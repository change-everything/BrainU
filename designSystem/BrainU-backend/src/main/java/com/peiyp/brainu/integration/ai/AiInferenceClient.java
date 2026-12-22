package com.peiyp.brainu.integration.ai;

import com.alibaba.fastjson.JSON;
import com.peiyp.brainu.config.BrainUAiProperties;
import com.peiyp.brainu.exception.SegmentException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.net.SocketTimeoutException;

/**
 * HTTP client for the Python inference service.
 */
@Component
public class AiInferenceClient {

    private final RestTemplate restTemplate;
    private final BrainUAiProperties properties;

    public AiInferenceClient(
            @Qualifier("brainuAiRestTemplate") RestTemplate restTemplate,
            BrainUAiProperties properties) {
        this.restTemplate = restTemplate;
        this.properties = properties;
    }

    public String segment(String modelPath, String filePath, String modelName) {
        String endpoint = trimTrailingSlash(properties.getBaseUrl()) + "/segment";
        AiSegmentRequest payload = new AiSegmentRequest(modelPath, filePath, modelName);

        try {
            ResponseEntity<AiSegmentResponse> response = restTemplate.postForEntity(
                    endpoint, payload, AiSegmentResponse.class);
            AiSegmentResponse body = response.getBody();
            if (body == null || !StringUtils.hasText(body.getImagePath())) {
                throw new SegmentException("推理服务没有返回切片路径，请查看 Python 日志");
            }
            return body.getImagePath();
        } catch (HttpStatusCodeException e) {
            throw new SegmentException(reasonOf(e), e);
        } catch (RestClientException e) {
            if (e.getCause() instanceof SocketTimeoutException) {
                throw new SegmentException("推理超过了等待时间，请查看 Python 日志", e);
            }
            throw new SegmentException("连不上推理服务，请确认 Python 服务已启动", e);
        }
    }

    /**
     * 推理服务出错时在 message 里说明原因
     */
    private String reasonOf(HttpStatusCodeException e) {
        try {
            String message = JSON.parseObject(e.getResponseBodyAsString()).getString("message");
            if (StringUtils.hasText(message)) {
                return message;
            }
        } catch (RuntimeException ignored) {
            // 返回的不是 JSON，用下面的通用说明
        }
        return "推理服务出错（" + e.getRawStatusCode() + "），请查看 Python 日志";
    }

    private String trimTrailingSlash(String value) {
        if (!StringUtils.hasText(value)) {
            throw new IllegalStateException("brainu.ai.base-url must not be empty");
        }
        return value.replaceAll("/+$", "");
    }
}
