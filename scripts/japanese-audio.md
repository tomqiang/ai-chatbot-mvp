# 动漫日语音频

网站从 `public/audio/japanese/<voice>/<id>.mp3` 按需播放，使用站点现有登录保护。构建和播放都不需要安装语音模型。用户的跟读录音保留在浏览器内存，关闭对话框即释放。

合成音源为 VOICEVOX:四国めたん、VOICEVOX:玄野武宏、VOICEVOX:春日部つむぎ、VOICEVOX:白上虎太郎。请保留页面的音源署名。音频使用和再分发请遵守 [VOICEVOX 及各音源条款](https://github.com/VOICEVOX/voicevox_vvm#readme)。

## 本地补充音频

在仓库外准备一个工作目录，以下为本次使用的 Windows x64 配置。

- Python 3.12，安装 numpy、lameenc 1.9 和 [voicevox_core 0.17.1 的 Python wheel](https://github.com/VOICEVOX/voicevox_core/releases/tag/0.17.1)
- 解压 [CPU runtime 1.17.3](https://github.com/VOICEVOX/onnxruntime-builder/releases/tag/voicevox_onnxruntime-1.17.3) 和 [Open JTalk 1.11 字典](https://github.com/r9y9/open_jtalk/releases/tag/v1.11.1)，保留解压后的子目录
- 将 [0.vvm、4.vvm 和 9.vvm](https://github.com/VOICEVOX/voicevox_vvm/releases/tag/0.17.1) 放在工作目录根部

假设仓库和工作目录是同级目录，已在仓库中安装 npm 依赖，在工作目录执行以下命令。

```sh
node ../ai-chatbot-mvp/scripts/japanese-lines.cjs
python ../ai-chatbot-mvp/scripts/japanese-audio.py
```

Linux x64 也能跑同一份脚本：换成 voicevox_core 0.17.1 的 manylinux wheel 和 voicevox_onnxruntime-linux-x64-1.17.3，其余一样（2026-12-18 的听词音频就是这样生成的）。

例句里有引擎容易读错的汉字（比如 日本 读成 にっぽん、米 读成 べい、何ですか 读成 なにですか），在 `vocab.ts` 里给这个词写 `exSay`，只用于生成语音，页面上仍显示原句。只有假名、又以 は/へ 开头的词，脚本会改用片假名，免得被读成助词。生成后核对控制台里的读法。

听词的词和例句只用玄野武宏生成，放在 `public/audio/japanese/vocab/`，生成完脚本会改写 `features/japanese/lib/vocabAudio.ts`，网页就会用这些音频；还没生成的词自动用浏览器自带的日语语音。加了新词后再跑一遍这两条命令就行。

默认跳过已有音频。若修改了已有句子，传入 `--replace` 重新合成全部文件。生成脚本按假名指定音拍，を、ぢ、づ 采用现代标准读音。整句使用词典分析，更新后请核对控制台假名读法，试听各声线后再发布。新增声线时同步更新播放器、生成脚本和署名。
