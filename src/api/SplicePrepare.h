#pragma once

#include "api/SplicePlan.h"
#include "api/generated/AudioSchema.h"
#include <foobar2000/SDK/replaygain.h>
#include <wil/resource.h>

namespace splice_pcm {

struct Failure {
    End why;
    std::string message;
    const char* code = nullptr;
};

struct Preparation {
    api::audio::CommitSpliceParams options;
    t_replaygain_config gain;
    double bufferSeconds;
    bool locate;
    // 更换采样率时输出不停顿
    bool gapless;
};

// 独立的文件映射视图保留到主线程关闭 WebView2 缓冲之后，最后一份映射由后台释放
struct UploadView {
    ~UploadView();
    void Fill(HANDLE mapping, size_t bytes, abort_callback& abort);
    wil::unique_mapview_ptr<float> samples;
};

// 主线程持有共享缓冲直到任务完成。工作线程只读上传数据，只写未发布的计划
void Prepare(Plan& plan, const Preparation& request, const UploadView& view, abort_callback& abort);

}  // namespace splice_pcm
