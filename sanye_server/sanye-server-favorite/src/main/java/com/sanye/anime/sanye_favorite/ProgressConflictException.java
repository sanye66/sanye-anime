package com.sanye.anime.sanye_favorite;

public class ProgressConflictException extends RuntimeException {
    public ProgressConflictException() {
        super("观看进度已被其他会话更新，请重新读取后继续");
    }
}
