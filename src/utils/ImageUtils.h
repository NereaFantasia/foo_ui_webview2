#pragma once

#include <vector>
#include <cstddef>
#include <cstdint>

// Resize image using Windows Imaging Component (WIC)
// - If maxSize <= 0, returns empty vector
// - If the original fits both limits, returns empty (use the original data).
// - A small image above maxOriginalBytes is re-encoded at its original dimensions.
// - On success, returns resized JPEG data in the vector
std::vector<uint8_t> ResizeImageWIC(
    const uint8_t* srcData,
    size_t srcLen,
    int maxSize,
    int& outWidth,
    int& outHeight,
    const char*& outMimeType,
    size_t maxOriginalBytes = SIZE_MAX);
