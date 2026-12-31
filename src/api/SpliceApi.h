#pragma once

#include "api/generated/AudioSchema.h"

namespace splice_pcm {

void Register();
void Shutdown() noexcept;
api::audio::PcmSpliceState Resources();

}  // namespace splice_pcm
