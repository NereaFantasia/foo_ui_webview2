#pragma once

#include "api/generated/AudioSchema.h"

class WebViewHost;

namespace splice_pcm {

void Register();
void Shutdown() noexcept;
void InvalidateDocument(const WebViewHost& page) noexcept;
api::audio::PcmSpliceState Resources();

}  // namespace splice_pcm
