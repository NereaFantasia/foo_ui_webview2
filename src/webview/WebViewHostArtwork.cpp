/**
 * WebViewHostArtwork.cpp - WebViewHost 的封面协议
 *
 * fb2k://artwork、artwork:// 与 https 上的 /fb2k-artwork/ 路由的 WebResourceRequested 处理，
 * 以及进程级的缩放封面缓存与负缓存。
 */
#include "pch.h"
#include "webview/WebViewHost.h"
#include "webview/ArtworkWorkerQueue.h"
#include "webview/ScaledArtworkCache.h"
#include "api/ArtworkApi.h"
#include "api/ArtworkRequestParser.h"
#include "core/HttpFetchRules.h"
#include "utils/ArtworkCacheKey.h"
#include "utils/ImageUtils.h"
#include "utils/MediaContainerPath.h"
#include "utils/SubsongUtils.h"
#include "domain/PathSecurity.h"
#include <wrl/event.h>
#include <objidl.h>
#include <vector>
#include <functional>  // std::hash for ETag generation
#include <unordered_map>  // scaled artwork cache
#include <mutex>

using namespace Microsoft::WRL;

// ==========================================================================
// Scaled artwork response cache
// key: resolved external artwork path(s) when available, otherwise request path.
// This keeps embedded artwork isolated per track while allowing tracks that
// share the same folder image to reuse the same resized JPEG entry.
// ==========================================================================
namespace {
    static constexpr size_t MAX_SCALED_CACHE = 500;
    static constexpr size_t MAX_SCALED_CACHE_BYTES = 64ull * 1024 * 1024;
    static constexpr int SCALED_CACHE_TTL_SEC = 300;  // entries without a source fingerprint only
    static constexpr size_t MAX_NEGATIVE_CACHE = 4096;
    static constexpr int NEGATIVE_CACHE_TTL_SEC = 30;

    // Both caches lock internally; the async completion callback and the
    // synchronous fallback write through them so one eviction policy applies.
    artwork_cache::ScaledArtworkCache s_scaledArtworkCache{artwork_cache::ScaledArtworkLimits{
        MAX_SCALED_CACHE, MAX_SCALED_CACHE_BYTES, std::chrono::seconds(SCALED_CACHE_TTL_SEC)}};

    artwork_cache::ArtworkMissCache s_artworkMissCache{
        MAX_NEGATIVE_CACHE, std::chrono::seconds(NEGATIVE_CACHE_TTL_SEC)};
}

// Compute a source-content fingerprint from filesystem metadata.
// Returns an empty string when there are no source paths, or when one is a web address:
// the picture behind it can change without the address changing.
static std::string ComputeSourceFingerprint(const std::vector<std::string>& sourcePaths) {
    std::string data;
    data.reserve(sourcePaths.size() * 64);
    for (const auto& p : sourcePaths) {
        if (http_fetch::IsHttpUrl(p)) return {};
        // Source paths are canonical (file://, archive://); the stat needs the file on disk.
        const std::string onDisk = media_container_path::Unwrap(p);
        const std::wstring wp = pfc::stringcvt::string_wide_from_utf8(onDisk.c_str()).get_ptr();
        WIN32_FILE_ATTRIBUTE_DATA attrs = {};
        if (GetFileAttributesExW(wp.c_str(), GetFileExInfoStandard, &attrs)) {
            const uint64_t mtime =
                (static_cast<uint64_t>(attrs.ftLastWriteTime.dwHighDateTime) << 32) |
                static_cast<uint64_t>(attrs.ftLastWriteTime.dwLowDateTime);
            const uint64_t fsize =
                (static_cast<uint64_t>(attrs.nFileSizeHigh) << 32) |
                static_cast<uint64_t>(attrs.nFileSizeLow);
            data += p;
            data += ':';
            data += std::to_string(mtime);
            data += ':';
            data += std::to_string(fsize);
            data += ';';
        } else {
            // Stat failed: include path so a later successful stat produces a different hash.
            data += p;
            data += ":x;";
        }
    }
    return data;
}

// The cover's source files and every key derived from them. Resolving them opens
// the media file through album_art_manager_v2, which can block for seconds on slow
// or cloud storage, so the async path does it on the artwork worker.
struct ArtworkLookup {
    std::vector<std::string> sourcePaths;
    std::string fingerprint;
    std::string etag;  // empty without a fingerprint
    std::string negCacheKey;
    std::string cacheKey;  // empty when maxSize == 0
};

static ArtworkLookup ResolveArtworkLookup(const std::string& path, const std::string& type,
                                          int maxSize, abort_callback& abort) {
    ArtworkLookup lookup;
    artwork_internal::TryGetArtworkSourcePathsForPath(path, type, lookup.sourcePaths, abort);
    lookup.fingerprint = ComputeSourceFingerprint(lookup.sourcePaths);
    if (!lookup.fingerprint.empty()) {
        const size_t contentHash = std::hash<std::string>{}(
            lookup.fingerprint + type + std::to_string(maxSize));
        char etagBuffer[32];
        snprintf(etagBuffer, sizeof(etagBuffer), "\"%zx\"", contentHash);
        lookup.etag = etagBuffer;
    }
    lookup.negCacheKey =
        type + ":" + (lookup.sourcePaths.empty() ? path : lookup.sourcePaths[0]);
    if (maxSize > 0) {
        lookup.cacheKey = BuildScaledArtworkCacheKey(path, type, maxSize, lookup.sourcePaths);
    }
    return lookup;
}

// ETag is exposed so that cross-origin page scripts can read it, for example to
// revalidate a cover they keep in their own storage. Without a fingerprint the browser
// keeps the picture as long as the scaled cache does.
static std::wstring ArtworkOkHeaders(const std::string& mimeType, const std::string& etag, bool hasFingerprint) {
    return L"Content-Type: " + std::wstring(mimeType.begin(), mimeType.end()) +
           L"\r\nCache-Control: public, max-age=" + std::to_wstring(hasFingerprint ? 86400 : SCALED_CACHE_TTL_SEC) +
           L"\r\nETag: " +
           std::wstring(etag.begin(), etag.end()) +
           L"\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: ETag\r\n";
}

static std::wstring ArtworkNotModifiedHeaders(const std::string& etag) {
    return L"ETag: " + std::wstring(etag.begin(), etag.end()) +
           L"\r\nCache-Control: no-cache\r\nAccess-Control-Allow-Origin: *\r\n"
           L"Access-Control-Expose-Headers: ETag\r\n";
}

static bool IsNegativeCacheHit(const std::string& negCacheKey) {
    return s_artworkMissCache.Contains(negCacheKey, std::chrono::steady_clock::now());
}

static void RecordNegativeCacheMiss(const std::string& negCacheKey) {
    s_artworkMissCache.Record(negCacheKey, std::chrono::steady_clock::now());
}

// Authorize the original track spelling, including its container and subsong.
// A share that cannot be reached must not populate the missing-cover cache.
static artwork_worker::Access AuthorizeArtworkOnWorker(
    const artwork_worker::WorkItem& item, abort_callback& abort) {
    auto& security = PathSecurity::Instance();
    const std::wstring pathWide = pfc::stringcvt::string_wide_from_utf8(item.pathUtf8.c_str()).get_ptr();
    std::wstring permissionError;
    if (!security.ValidateMediaAccess(pathWide, permissionError, abort)) {
        return artwork_worker::Access::Denied;
    }
    const auto& physicalPath = item.nativePath.empty() ? item.pathUtf8 : item.nativePath;
    if (abort.is_aborting() || security.IsShareUnreachable(physicalPath)) {
        return artwork_worker::Access::Unavailable;
    }
    return artwork_worker::Access::Allowed;
}

static wil::com_ptr<ICoreWebView2WebResourceResponse> ArtworkForbiddenResponse(
    ICoreWebView2Environment* environment) {
    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
    const HRESULT hr = environment->CreateWebResourceResponse(
        nullptr, 403, L"Forbidden", L"Access-Control-Allow-Origin: *\r\n", &response);
    LOG("Artwork resource denied by MediaRead");
    if (FAILED(hr)) return {};
    return response;
}

// A scaled-cache hit leaves cacheKey empty so the completion does not write the entry back.
static std::optional<artwork_worker::ArtworkResult> PrepareArtworkOnWorker(
    artwork_worker::WorkItem& item, abort_callback& abort) {
    const ArtworkLookup lookup =
        ResolveArtworkLookup(item.pathUtf8, item.artworkType, item.maxSize, abort);
    item.fingerprint = lookup.fingerprint;
    item.etag = lookup.etag;
    item.negCacheKey = lookup.negCacheKey;
    item.cacheKey = lookup.cacheKey;

    artwork_worker::ArtworkResult answered;
    answered.etag = lookup.etag;
    answered.fingerprint = lookup.fingerprint;
    if (IsNegativeCacheHit(lookup.negCacheKey)) {
        answered.statusCode = 404;
        return answered;
    }
    if (!item.ifNoneMatchEtag.empty() && item.ifNoneMatchEtag == lookup.etag) {
        answered.statusCode = 304;
        answered.is304 = true;
        return answered;
    }
    if (!lookup.cacheKey.empty()) {
        if (const auto hit = s_scaledArtworkCache.Get(
                lookup.cacheKey, lookup.fingerprint, std::chrono::steady_clock::now())) {
            answered.statusCode = 200;
            answered.bytes = hit->bytes;
            answered.mime = hit->mimeType;
            if (answered.etag.empty()) {
                answered.etag = artwork_cache::ContentEtag(*hit->bytes);
                answered.is304 = answered.etag == item.ifNoneMatchEtag;
            }
            return answered;
        }
    }
    return std::nullopt;
}

// Serve a scaled-cache hit as a 200 response; false on miss so the caller
// continues to the extractor. The current source fingerprint decides freshness:
// an entry written for a different mtime/size of the same cover file is a miss.
// Shared bytes come out of the cache lock; the response is built outside it.
static bool TryRespondFromScaledCache(
    ICoreWebView2Environment* environment,
    ICoreWebView2WebResourceRequestedEventArgs* args,
    const std::string& cacheKey,
    const std::string& sourceFingerprint,
    const std::string& etag)
{
    if (cacheKey.empty() || !environment || !args) return false;
    const auto hit = s_scaledArtworkCache.Get(
        cacheKey, sourceFingerprint, std::chrono::steady_clock::now());
    if (!hit) return false;
    const std::vector<uint8_t>& hitBytes = *hit->bytes;
    wil::com_ptr<IStream> cacheStream;
    cacheStream.attach(SHCreateMemStream(hitBytes.data(), static_cast<UINT>(hitBytes.size())));
    if (!cacheStream) return false;
    const std::wstring headers = ArtworkOkHeaders(
        hit->mimeType, etag.empty() ? artwork_cache::ContentEtag(hitBytes) : etag, !sourceFingerprint.empty());
    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
    if (SUCCEEDED(environment->CreateWebResourceResponse(
            cacheStream.get(), 200, L"OK", headers.c_str(), &response))) {
        args->put_Response(response.get());
        LOG("Scaled artwork cache hit: ", hitBytes.size(), " bytes");
    }
    return true;
}

// ==========================================================================
// Custom protocol handler
// fb2k://artwork, artwork://, https://fb2k-routes.invalid/fb2k-artwork/*
// ==========================================================================
void WebViewHost::SetupCustomProtocol() {
    if (!webview_) {
        LOG("SetupCustomProtocol: webview_ is null");
        return;
    }
    
    // 获取 ICoreWebView2_2 接口以添加 WebResourceRequested 过滤器
    wil::com_ptr<ICoreWebView2_2> webview2;
    HRESULT hr = webview_->QueryInterface(IID_PPV_ARGS(&webview2));
    if (FAILED(hr) || !webview2) {
        LOG("Failed to get ICoreWebView2_2 for custom protocol, HRESULT: ", pfc::format_hex((uint32_t)hr));
        return;
    }
    
    // 添加 URI 过滤器 - fb2k://artwork/* 和 artwork://*
    std::wstring fb2kArtworkFilter(L"fb2k://artwork/*");
    hr = webview2->AddWebResourceRequestedFilter(fb2kArtworkFilter.c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    if (FAILED(hr)) {
        LOG("Failed to add fb2k://artwork filter, HRESULT: ", pfc::format_hex((uint32_t)hr));
    }
    
    std::wstring artworkFilter(L"artwork://*");
    hr = webview2->AddWebResourceRequestedFilter(artworkFilter.c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    if (FAILED(hr)) {
        LOG("Failed to add artwork:// filter, HRESULT: ", pfc::format_hex((uint32_t)hr));
    }
    
    // 添加 HTTPS 路由过滤器 - 用于 Canvas CORS 支持：响应带 Access-Control-Allow-Origin: *，
    // 页面给 <img> 设 crossorigin 即可读回像素。主机名不能是做过虚拟主机映射的那个（见 media/MediaService.h）。
    std::wstring httpsArtworkFilter(L"https://fb2k-routes.invalid/fb2k-artwork/*");
    hr = webview2->AddWebResourceRequestedFilter(httpsArtworkFilter.c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    if (FAILED(hr)) {
        LOG("Failed to add https artwork filter, HRESULT: ", pfc::format_hex((uint32_t)hr));
    } else {
        LOG("✓ Added https artwork route filter");
    }
    
    // 注册请求处理程序
    hr = webview_->add_WebResourceRequested(
        Callback<ICoreWebView2WebResourceRequestedEventHandler>(
            [this](ICoreWebView2* /*sender*/, ICoreWebView2WebResourceRequestedEventArgs* args) {
                // 纵深防御：顶层 catch-all，防止 bad_alloc/length_error 等异常逃逸 COM 回调边界触发 terminate()。
                try {
                wil::com_ptr<ICoreWebView2WebResourceRequest> request;
                if (FAILED(args->get_Request(&request)) || !request) {
                    return S_OK;
                }
                
                wil::unique_cotaskmem_string uri;
                if (FAILED(request->get_Uri(&uri)) || !uri) {
                    return S_OK;
                }
                
                std::wstring uriStr(uri.get());
                
                // 检查是否是我们的自定义协议或 https 路由
                std::wstring fb2kPrefix(L"fb2k://artwork/");
                std::wstring artworkPrefix(L"artwork://");
                bool isFb2kArtwork = (uriStr.find(fb2kPrefix) == 0);
                bool isArtworkScheme = (uriStr.find(artworkPrefix) == 0);
                std::wstring httpsPrefix(L"https://fb2k-routes.invalid/fb2k-artwork/");
                bool isHttpsArtwork = (uriStr.find(httpsPrefix) == 0);

                if (!isFb2kArtwork && !isArtworkScheme && !isHttpsArtwork) {
                    return S_OK;  // 不是我们的协议
                }
                
                // 处理 OPTIONS 预检请求 (CORS preflight)
                wil::unique_cotaskmem_string method;
                if (FAILED(request->get_Method(&method)) || !method) {
                    return S_OK;
                }
                const std::wstring methodStr(method.get());
                if (methodStr == L"OPTIONS") {
                        wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                        std::wstring corsHeaders = 
                            L"Access-Control-Allow-Origin: *\r\n"
                            L"Access-Control-Allow-Methods: GET, OPTIONS\r\n"
                            L"Access-Control-Allow-Headers: *\r\n"
                            L"Access-Control-Max-Age: 86400\r\n";
                        if (SUCCEEDED(environment_->CreateWebResourceResponse(
                                nullptr, 204, L"No Content", corsHeaders.c_str(), &response))) {
                            args->put_Response(response.get());
                            LOG("OPTIONS preflight response sent");
                        }
                        return S_OK;
                }
                if (methodStr != L"GET") {
                    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                    if (SUCCEEDED(environment_->CreateWebResourceResponse(
                            nullptr, 405, L"Method Not Allowed",
                            L"Allow: GET, OPTIONS\r\nAccess-Control-Allow-Origin: *\r\n",
                            &response))) {
                        args->put_Response(response.get());
                    }
                    return S_OK;
                }

                const std::string uriUtf8 =
                    pfc::stringcvt::string_utf8_from_wide(uriStr.c_str()).get_ptr();
                const auto parsed = artwork_request::Parse(uriUtf8);
                if (!parsed.ok()) {
                    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                    const int status = parsed.httpStatus();
                    const wchar_t* reason = status == 414 ? L"URI Too Long" : L"Bad Request";
                    if (SUCCEEDED(environment_->CreateWebResourceResponse(
                            nullptr, status, reason, L"Access-Control-Allow-Origin: *\r\n",
                            &response))) {
                        args->put_Response(response.get());
                    }
                    return S_OK;
                }

                const std::string& pathUtf8 = parsed.request.path;
                const std::string& artworkType = parsed.request.type;
                const int maxSize = parsed.request.maxSize;
                const auto lifecycleCapture = artworkLifecycle_.CaptureRequest();
                if (!lifecycleCapture.has_value()) {
                    return S_OK;
                }
                auto instrumentation = artworkInstrumentation_.Begin({
                    isFb2kArtwork ? "fb2k" : (isArtworkScheme ? "artwork" : "same-origin"),
                    GetCurrentThreadId(), ownerThreadId_,
                    lifecycleCapture->navigationGeneration,
                    lifecycleCapture->hostGeneration,
                    pathUtf8, artworkType, static_cast<uint32_t>(maxSize),
                });
                // MediaRead may probe a network share, so defer it along with extraction.
                wil::com_ptr<ICoreWebView2Deferral> deferral;
                if (SUCCEEDED(args->GetDeferral(&deferral)) && deferral) {
                    bool accepted = false;
                    const auto rollback = wil::scope_exit([&] {
                        if (!accepted) {
                            artworkLifecycle_.Complete(*lifecycleCapture);
                            deferral->Complete();
                        }
                    });
                    instrumentation.SetPermissionResult("deferred");
                    // Capture everything needed for owner-thread completion.
                    // artworkHostAlive_ guards against WebViewHost destruction.
                    auto aliveFlag   = artworkHostAlive_;
                    auto envCapture  = environment_;   // COM AddRef
                    wil::com_ptr<ICoreWebView2WebResourceRequestedEventArgs> argsCapture = args;
                    auto lifecycle   = &artworkLifecycle_;
                    auto capture     = *lifecycleCapture;

                    // Compared on the worker once the ETag is known.
                    std::string ifNoneMatchEtag;
                    {
                        wil::com_ptr<ICoreWebView2HttpRequestHeaders> reqHdrs2;
                        if (SUCCEEDED(request->get_Headers(&reqHdrs2)) && reqHdrs2) {
                            if (wil::unique_cotaskmem_string inm;
                                SUCCEEDED(reqHdrs2->GetHeader(L"If-None-Match", &inm)) && inm)
                                ifNoneMatchEtag = pfc::stringcvt::string_utf8_from_wide(
                                    inm.get()).get_ptr();
                        }
                    }

                    artwork_worker::WorkItem workItem;
                    workItem.pathUtf8        = pathUtf8;
                    // Lane selection needs the native spelling. Only file-relative://
                    // needs the SDK to expand the portable base directory.
                    if (SubsongUtils::TryResolveNativeMediaPath(pathUtf8, workItem.nativePath)) {
                        workItem.nativePath =
                            fb2k_paths::SplitSubsongPath(workItem.nativePath).path;
                    }
                    workItem.artworkType     = artworkType;
                    workItem.maxSize         = maxSize;
                    workItem.flightKey       = pathUtf8 + '\n' + artworkType + '\n' +
                                               std::to_string(maxSize) + '\n' + ifNoneMatchEtag;
                    workItem.ifNoneMatchEtag = std::move(ifNoneMatchEtag);
                    workItem.navGen          = lifecycleCapture->navigationGeneration;
                    workItem.hostGen         = lifecycleCapture->hostGeneration;
                    workItem.abort           = std::make_shared<abort_callback_impl>();
                    workItem.authorize       = AuthorizeArtworkOnWorker;
                    workItem.prepare         = PrepareArtworkOnWorker;
                    workItem.requestId       = capture.requestId;
                    auto complete = [
                        aliveFlag, envCapture, argsCapture = std::move(argsCapture),
                        deferral, lifecycle, capture
                    ](const artwork_worker::ArtworkResult& result) {
                        const auto finish = wil::scope_exit([&] { deferral->Complete(); });
                        if (!aliveFlag->load(std::memory_order_acquire)) return;
                        if (lifecycle->Complete(capture) != artwork_request::CompletionResult::Accepted) return;

                        wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                        const auto& sharedBytes = result.bytes;
                        const bool hasPicture = result.statusCode == 200 && sharedBytes && !sharedBytes->empty();
                        if (hasPicture && !result.cacheKey.empty()) {
                            s_scaledArtworkCache.Put(
                                result.cacheKey, sharedBytes, result.mime, result.fingerprint,
                                std::chrono::steady_clock::now());
                        }
                        if (result.is304) {
                            const std::wstring h304 = ArtworkNotModifiedHeaders(result.etag);
                            envCapture->CreateWebResourceResponse(
                                nullptr, 304, L"Not Modified", h304.c_str(), &response);
                        } else if (hasPicture) {
                            wil::com_ptr<IStream> stream;
                            stream.attach(SHCreateMemStream(sharedBytes->data(), static_cast<UINT>(sharedBytes->size())));
                            if (stream) {
                                const std::wstring h = ArtworkOkHeaders(
                                    result.mime, result.etag, !result.fingerprint.empty());
                                envCapture->CreateWebResourceResponse(
                                    stream.get(), 200, L"OK", h.c_str(), &response);
                            }
                        } else if (result.statusCode == 403) {
                            response = ArtworkForbiddenResponse(envCapture.get());
                        } else if (result.statusCode == 404) {
                            if (result.isNegative && !result.negCacheKey.empty()) {
                                RecordNegativeCacheMiss(result.negCacheKey);
                            }
                            envCapture->CreateWebResourceResponse(
                                nullptr, 404, L"Not Found",
                                L"Cache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\n",
                                &response);
                        } else {
                            // 503 (unreachable share or cancellation) or 500
                            const int sc = result.statusCode;
                            const wchar_t* reason = sc == 503
                                ? L"Service Unavailable" : L"Internal Server Error";
                            const std::wstring h5xx =
                                sc == 503
                                ? L"Retry-After: 5\r\nAccess-Control-Allow-Origin: *\r\n"
                                : L"Access-Control-Allow-Origin: *\r\n";
                            envCapture->CreateWebResourceResponse(
                                nullptr, sc, reason, h5xx.c_str(), &response);
                        }

                        if (response && argsCapture) {
                            argsCapture->put_Response(response.get());
                        }
                        LOG("[ArtworkWorker] async complete: status=", result.statusCode);
                    };

                    if (artworkWorkerQueue_ &&
                        artworkWorkerQueue_->Submit(std::move(workItem), std::move(complete))) {
                        accepted = true;
                        instrumentation.RecordExtractor();
                        instrumentation.Complete("async", "worker-queued");
                        return S_OK;
                    }

                    // Queue full / worker unavailable — respond 503 and complete deferral.
                    wil::com_ptr<ICoreWebView2WebResourceResponse> response503;
                    if (SUCCEEDED(environment_->CreateWebResourceResponse(
                            nullptr, 503, L"Service Unavailable",
                            L"Retry-After: 5\r\nAccess-Control-Allow-Origin: *\r\n",
                            &response503))) {
                        args->put_Response(response503.get());
                    }
                    instrumentation.Complete("rejected", "worker-queue-full");
                    return S_OK;
                }

                // Without a deferral, authorize synchronously before the first lookup.
                const std::wstring pathWide =
                    pfc::stringcvt::string_wide_from_utf8(pathUtf8.c_str()).get_ptr();
                std::wstring permissionError;
                if (!PathSecurity::Instance().ValidateMediaAccess(pathWide, permissionError)) {
                    instrumentation.SetPermissionResult("denied");
                    instrumentation.Complete("denied", "permission-denied");
                    artworkLifecycle_.Complete(*lifecycleCapture);
                    if (auto response = ArtworkForbiddenResponse(environment_.get())) {
                        args->put_Response(response.get());
                    }
                    return S_OK;
                }
                instrumentation.SetPermissionResult("allowed");
                instrumentation.RecordSourceResolve();
                const ArtworkLookup lookup =
                    ResolveArtworkLookup(pathUtf8, artworkType, maxSize, fb2k::noAbort);
                const std::string& sourceFingerprint = lookup.fingerprint;
                const std::string& etag = lookup.etag;
                const std::string& negCacheKey = lookup.negCacheKey;
                const std::string& cacheKey = lookup.cacheKey;
                LOG("Artwork resource authorized: type=", artworkType.c_str(),
                    ", maxSize=", maxSize, ", sources=",
                    static_cast<int>(lookup.sourcePaths.size()));

                // === Negative cache check (avoids extractor on known-missing artwork) ===
                if (IsNegativeCacheHit(negCacheKey)) {
                    instrumentation.Complete("missing", "negative-cache-hit");
                    artworkLifecycle_.Complete(*lifecycleCapture);
                    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                    if (SUCCEEDED(environment_->CreateWebResourceResponse(
                            nullptr, 404, L"Not Found",
                            L"Cache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\n",
                            &response))) {
                        args->put_Response(response.get());
                    }
                    return S_OK;
                }

                // === If-None-Match against source-aware ETag (after source resolve) ===
                {
                    wil::com_ptr<ICoreWebView2HttpRequestHeaders> reqHdrs;
                    if (wil::unique_cotaskmem_string ifNoneMatch;
                        SUCCEEDED(request->get_Headers(&reqHdrs)) && reqHdrs &&
                        SUCCEEDED(reqHdrs->GetHeader(L"If-None-Match", &ifNoneMatch)) &&
                        ifNoneMatch) {
                        const std::string ifNoneMatchStr(
                            pfc::stringcvt::string_utf8_from_wide(ifNoneMatch.get()).get_ptr());
                        if (!etag.empty() && ifNoneMatchStr == etag) {
                            const std::wstring headers304 = ArtworkNotModifiedHeaders(etag);
                            wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                            if (SUCCEEDED(environment_->CreateWebResourceResponse(
                                    nullptr, 304, L"Not Modified",
                                    headers304.c_str(), &response))) {
                                args->put_Response(response.get());
                                LOG("Artwork 304 Not Modified (source-aware ETag)");
                            }
                            instrumentation.Complete("not-modified", "etag-match");
                            artworkLifecycle_.Complete(*lifecycleCapture);
                            return S_OK;
                        }
                    }
                }

                // === Scaled artwork cache lookup ===
                if (maxSize > 0 && TryRespondFromScaledCache(
                        environment_.get(), args, cacheKey, sourceFingerprint, etag)) {
                    instrumentation.Complete("success", "scaled-cache-hit");
                    artworkLifecycle_.Complete(*lifecycleCapture);
                    return S_OK;
                }

                instrumentation.RecordExtractor();
                artwork_internal::BinaryArtwork artwork;
                bool found = artwork_internal::GetArtworkBinaryForPath(pathUtf8, artworkType, artwork);
                
                if (!found || artwork.bytes.empty()) {
                    RecordNegativeCacheMiss(negCacheKey);
                    instrumentation.Complete("missing", "artwork-not-found");
                    artworkLifecycle_.Complete(*lifecycleCapture);
                    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                    if (SUCCEEDED(environment_->CreateWebResourceResponse(
                            nullptr, 404, L"Not Found",
                            L"Cache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\n",
                            &response))) {
                        args->put_Response(response.get());
                    }
                    return S_OK;
                }
                
                // Resize if maxSize is specified
                const uint8_t* finalData = artwork.bytes.data();
                size_t finalSize = artwork.bytes.size();
                std::string finalMimeType = artwork.mimeType;
                std::vector<uint8_t> resizedData;
                
                if (maxSize > 0) {
                    instrumentation.RecordResize();
                    int outWidth = 0, outHeight = 0;
                    const char* outMimeType = nullptr;
                    
                    resizedData = ResizeImageWIC(
                        artwork.bytes.data(),
                        artwork.bytes.size(),
                        maxSize,
                        outWidth,
                        outHeight,
                        outMimeType
                    );
                    
                    if (!resizedData.empty()) {
                        finalData = resizedData.data();
                        finalSize = resizedData.size();
                        finalMimeType = outMimeType;
                        LOG("Image resized to ", outWidth, "x", outHeight, ", ", finalSize, " bytes");

                        // Same cache and eviction policy as the async completion path.
                        s_scaledArtworkCache.Put(
                            cacheKey,
                            std::make_shared<const std::vector<uint8_t>>(resizedData),
                            finalMimeType, sourceFingerprint,
                            std::chrono::steady_clock::now());
                    } else if (outWidth > 0) {
                        LOG("Image already ", outWidth, "x", outHeight, ", no resize needed");
                    }
                }
                
                // Build 200 response with artwork data
                wil::com_ptr<IStream> stream;
                stream.attach(SHCreateMemStream(finalData, static_cast<UINT>(finalSize)));
                if (stream) {
                    const std::wstring headers = ArtworkOkHeaders(
                        finalMimeType, etag.empty() ? artwork_cache::ContentEtag({finalData, finalSize}) : etag,
                        !sourceFingerprint.empty());

                    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                    if (SUCCEEDED(environment_->CreateWebResourceResponse(
                            stream.get(), 200, L"OK", headers.c_str(), &response))) {
                        args->put_Response(response.get());
                        LOG("Artwork response sent: ", finalSize, " bytes, type: ", finalMimeType.c_str());
                    }
                }

                instrumentation.Complete("success", "response-created");
                artworkLifecycle_.Complete(*lifecycleCapture);
                
                return S_OK;
                } catch (...) {
                    wil::com_ptr<ICoreWebView2WebResourceResponse> response;
                    if (environment_ && SUCCEEDED(environment_->CreateWebResourceResponse(
                            nullptr, 500, L"Internal Server Error",
                            L"Access-Control-Allow-Origin: *\r\n", &response))) {
                        args->put_Response(response.get());
                    }
                    return S_OK;
                }
            }
        ).Get(),
        &artworkResourceRequestedToken_
    );
    
    if (SUCCEEDED(hr)) {
        artworkLifecycle_.RecordTokenAdd(
            artwork_request::TokenKind::WebResourceRequested, true);
        LOG("Custom protocol handlers registered (fb2k://artwork, artwork://)");
    } else {
        LOG("Failed to register WebResourceRequested handler, HRESULT: ", pfc::format_hex((uint32_t)hr));
    }
}
