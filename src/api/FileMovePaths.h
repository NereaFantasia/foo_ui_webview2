#pragma once

#include <filesystem>
#include <utility>
#include <vector>

namespace file_moves {

struct MovedFile {
    std::filesystem::path source;
    std::filesystem::path destination;
};

using FileMoves = std::vector<MovedFile>;

// 文件来自源目录的枚举结果，按路径分量计算相对位置，不要求目标目录已经存在
inline FileMoves MapDirectoryMoves(const std::filesystem::path& source,
                                   const std::filesystem::path& destination,
                                   std::vector<std::filesystem::path> files) {
    FileMoves moves;
    moves.reserve(files.size());
    for (auto& file : files) {
        auto target = destination / file.lexically_relative(source);
        moves.push_back({std::move(file), std::move(target)});
    }
    return moves;
}

} // namespace file_moves
