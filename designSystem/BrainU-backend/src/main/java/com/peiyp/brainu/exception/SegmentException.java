package com.peiyp.brainu.exception;

/**
 * 导入或分割没有完成。message 会直接显示给医生，要写清原因和下一步。
 */
public class SegmentException extends RuntimeException {

    public SegmentException(String message) {
        super(message);
    }

    public SegmentException(String message, Throwable cause) {
        super(message, cause);
    }
}
