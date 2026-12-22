package com.peiyp.brainu.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.peiyp.brainu.entity.BrainFile;
import com.peiyp.brainu.entity.ModelInfo;
import com.peiyp.brainu.entity.NotifyInfo;
import com.peiyp.brainu.entity.PatientInfo;
import com.peiyp.brainu.exception.SegmentException;
import com.peiyp.brainu.mapper.BrainFileMapper;
import com.peiyp.brainu.integration.ai.AiInferenceClient;
import com.peiyp.brainu.res.Constants;
import com.peiyp.brainu.service.IModelInfoService;
import com.peiyp.brainu.service.INotifyInfoService;
import com.peiyp.brainu.service.PatientInfoService;
import com.peiyp.brainu.service.SegmentService;
import com.peiyp.brainu.util.MinioUtil;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import javax.annotation.Resource;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.File;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * @author PeiYP
 * @since 2023年03月16日 18:01
 */
@Service
public class SegmentServiceImpl implements SegmentService {

    /**
     * Python 写在上传目录里的分割结果
     */
    private static final String RESULT_FILE = "result.mha";

    @Resource
    private MinioUtil minioUtil;
    @Resource
    private BrainFileMapper brainFileMapper;
    @Resource
    private PatientInfoService patientInfoService;
    @Resource
    private IModelInfoService modelInfoService;
    @Resource
    private INotifyInfoService notifyInfoService;
    @Resource
    private AiInferenceClient aiInferenceClient;

    @Resource
    private TransactionTemplate transactionTemplate;

    /**
     * MRI 上传目录，Python 推理服务也要能访问
     */
    @Value("${brainu.upload-dir:uploads}")
    private String uploadDir;

    @Override
    @Transactional(rollbackFor = RuntimeException.class)
    public String folderUpload(List<MultipartFile> files, PatientInfo patientInfo) {
        long patientId = IdWorker.getId();
        patientInfo.setId(patientId);
        patientInfo.setIsHandle(0);
        patientInfo.setCreateTime(new Date());
        boolean b = patientInfoService.save(patientInfo);

        NotifyInfo notifyInfo = new NotifyInfo();
        notifyInfo.setPatientId(patientId);
        notifyInfo.setContext("您有新患者等待处理:【" + patientInfo.getPatientName() + "】");
        notifyInfo.setIsHandle(0);
        notifyInfo.setCreateTime(LocalDateTime.now());
        notifyInfoService.save(notifyInfo);


        String fileId = UUID.randomUUID().toString().replace("-", "");
        Path folder = Paths.get(uploadDir).toAbsolutePath().normalize().resolve(fileId);
        try {
            Files.createDirectories(folder);
            for (MultipartFile file : files) {
                file.transferTo(folder.resolve(baseName(file.getOriginalFilename())));
            }
        } catch (IOException e) {
            throw new SegmentException("影像文件没有保存成功，请检查服务器上传目录的权限和剩余空间", e);
        }
        String uploadPath = folder + File.separator;

        BrainFile brainFile = new BrainFile();
        brainFile.setUploadPath(uploadPath);
        brainFile.setFileId(fileId);
        brainFile.setPatientId(patientId);
        brainFile.setCreateTime(new Date());
        brainFileMapper.insert(brainFile);
        return folder.toString();
    }

    /**
     * 选择文件夹上传时，文件名可能带有目录
     */
    private String baseName(String filename) {
        String name = filename == null ? "" : filename.substring(Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\')) + 1);
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
            throw new SegmentException("有文件缺少文件名，请重新选择文件夹");
        }
        return name;
    }


    @Override
    public String segment(String modelId, String patientId, HttpServletRequest request) {
        BrainFile brainFile = brainFileMapper.selectOne(new LambdaQueryWrapper<BrainFile>()
                .eq(BrainFile::getPatientId, patientId));
        if (brainFile == null) {
            throw new SegmentException("没有找到这个病例的影像文件，请重新导入");
        }
        ModelInfo model = modelInfoService.getById(modelId);
        if (model == null) {
            throw new SegmentException("没有找到所选的模型，请刷新后重新选择");
        }

        // 推理要几分钟，不能放在事务里占用数据库连接
        String imagePath = aiInferenceClient.segment(model.getModelPath(), brainFile.getUploadPath(), model.getModelName());

        // 只更新分割相关的字段，不覆盖推理期间对患者信息的修改
        PatientInfo result = new PatientInfo();
        result.setId(Long.valueOf(patientId));
        result.setIsHandle(1);
        result.setHandleBy((String) request.getAttribute("doctorId"));
        result.setImgPath(imagePath);
        result.setUpdateTime(new Date());
        transactionTemplate.executeWithoutResult(status -> {
            if (!patientInfoService.updateById(result)) {
                throw new SegmentException("分割完成了，但这个病例已被删除");
            }
            notifyInfoService.lambdaUpdate()
                    .eq(NotifyInfo::getPatientId, result.getId())
                    .set(NotifyInfo::getIsHandle, 1)
                    .update();
        });
        return imagePath;
    }

    @Override
    public Map<String, List<String>> previewPicUrl(String rootPath) {
        Map<String, List<String>> res = new HashMap<>();
        List<String> seList = new ArrayList<>();
        List<String> seSideList = new ArrayList<>();
        List<String> seFontList = new ArrayList<>();
        for (int i = 0; i < 155; i++) {
            String sePath = "/se/image_" + i + ".png";
            String seUrl = minioUtil.getUploadedObjectUrl(Constants.BUCKET_NAME, rootPath + sePath, 1, TimeUnit.DAYS);
            seList.add(seUrl);
        }
        for (int i = 0; i < 240; i++) {
            String seFontPath = "/seFont/image_" + i + ".png";
            String seFontUrl = minioUtil.getUploadedObjectUrl(Constants.BUCKET_NAME, rootPath + seFontPath, 1, TimeUnit.DAYS);
            seFontList.add(seFontUrl);
        }
        for (int i = 0; i < 240; i++) {
            String seSidePath = "/seSide/image_" + i + ".png";
            String seSideUrl = minioUtil.getUploadedObjectUrl(Constants.BUCKET_NAME, rootPath + seSidePath, 1, TimeUnit.DAYS);
            seSideList.add(seSideUrl);
        }
        res.put("seList", seList);
        res.put("seFontList", seFontList);
        res.put("seSideList", seSideList);
        return res;
    }


    @Override
    public List<String> changePicUrl(String rootPath, String key) {

        List<String> list = new ArrayList<>();
        int index = 155;
        if (!key.equals("se")) {
            index = 240;
        }

        for (int i = 0; i < index; i++) {
            String path = "/" + key + "/image_" + i + ".png";
            String url = minioUtil.getUploadedObjectUrl(Constants.BUCKET_NAME, rootPath + path, 1, TimeUnit.DAYS);
            list.add(url);
        }

        return list;
    }

    @Override
    public void download(String bucketName, String bucketFileName, String originalFilename, HttpServletResponse response) {
        minioUtil.download(bucketName, bucketFileName, originalFilename, response);
    }

    @Override
    public String previewPic(String rootPath) {
        String path = rootPath + "/se/image_80.png";
        return minioUtil.getUploadedObjectUrl(Constants.BUCKET_NAME, path, 1, TimeUnit.DAYS);
    }

    @Override
    public void downloadTumor(String patientId, HttpServletResponse response) {
        BrainFile brainFile = brainFileMapper.selectOne(new LambdaQueryWrapper<BrainFile>()
                .eq(BrainFile::getPatientId, patientId));
        Path result = brainFile == null ? null : Paths.get(brainFile.getUploadPath(), RESULT_FILE);
        if (result == null || !Files.isRegularFile(result)) {
            throw new SegmentException("服务器上没有这个病例的分割文件，请重新分割");
        }
        try {
            //设置强制下载不打开
            response.setContentType("application/force-download");
            response.addHeader("Content-Disposition", "attachment;filename=" + RESULT_FILE);
            response.setContentLengthLong(Files.size(result));
            Files.copy(result, response.getOutputStream());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
