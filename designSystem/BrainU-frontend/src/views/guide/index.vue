<template>
  <div class="page guide">
    <header class="page__head"><h1>使用说明</h1></header>
    <ol class="sheet guide__steps">
      <li>
        <h2>导入影像</h2>
        <p>在<router-link to="/import">导入影像</router-link>里选择一个病例文件夹，填写患者信息。文件夹里需要下面四个 mha 文件，文件名区分大小写，尺寸是 240 × 240 × 155。标注可有可无：</p>
        <dl>
          <div><dt>Flair</dt><dd>Case001_Flair.mha</dd></div>
          <div><dt>T1</dt><dd>Case001_T1.mha</dd></div>
          <div><dt>T1c</dt><dd>Case001_T1c.mha</dd></div>
          <div><dt>T2</dt><dd>Case001_T2.mha</dd></div>
          <div><dt>标注 OT</dt><dd>Case001_OT.mha，可选，有的话会在后端日志里记录 Dice</dd></div>
        </dl>
      </li>
      <li>
        <h2>开始分割</h2>
        <p>导入后不会自动分割。在<router-link to="/cases">病例</router-link>的“待分割”里选中病例，选择模型，再点“开始分割”。系统一次只处理一个病例，等待时可以离开页面。</p>
      </li>
      <li>
        <h2>查看结果</h2>
        <p>完成后病例会移到“已分割”。打开影像工作站可以同时看轴位、矢状位和冠状位，滚轮翻层，点按图像让其他方向跳到同一位置，按 S 键对比原始影像。</p>
        <p>右下角是脑和肿瘤的 3D 模型，第一次打开需要等几秒。放大后可以调节脑的不透明度，单独显示坏死、水肿等区域。</p>
      </li>
      <li>
        <h2>下载</h2>
        <p>病例详情里的“下载分割文件”得到完整的 mha 分割结果；影像工作站里的“下载当前切片”得到正在看的这一层图片，放大 3D 模型后可以下载 GLB 模型文件。</p>
      </li>
    </ol>
    <p class="guide__notice">BrainU 用于教学和科研，未经医疗器械认证，分割结果不能作为诊断或治疗的依据。</p>
  </div>
</template>

<script>
export default { name: 'Guide' }
</script>

<style lang="scss" scoped>
.guide { max-width: 800px; }
.guide__steps {
  counter-reset: step;
  li { position: relative; padding: 24px 28px 24px 68px; counter-increment: step; & + li { border-top: 1px solid var(--line); } }
  li::before { content: counter(step); position: absolute; left: 28px; top: 21px; color: var(--action); font-size: 22px; font-weight: 700; }
  h2 { margin-bottom: 4px; font-size: 17px; }
  p { max-width: 62ch; }
  dl { margin-top: 12px; }
  dl > div { display: flex; padding: 5px 0; }
  dt { flex: 0 0 88px; color: var(--ink-soft); }
}
.guide__notice { margin-top: 20px; color: var(--ink-soft); }
</style>
