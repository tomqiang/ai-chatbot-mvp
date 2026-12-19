"""Run in an offline VOICEVOX workspace with lines.json, dictionary, VVM and ONNX runtime."""
import io, json, wave, sys
import lameenc
import numpy as np
from voicevox_core.blocking import Onnxruntime,OpenJtalk,Synthesizer,VoiceModelFile
from pathlib import Path
# Windows 用 .dll，Linux 用 .so，同一份脚本两边都能跑。
lib=next(p for pat in ('*/lib/voicevox_onnxruntime.dll','*/lib/libvoicevox_onnxruntime.so') for p in Path('.').glob(pat))
rt=Onnxruntime.load_once(filename=str(lib.resolve()))
s=Synthesizer(rt, OpenJtalk('open_jtalk_dic_utf_8-1.11'),acceleration_mode='CPU',cpu_num_threads=4)
for model in [0,4,9]:
 with VoiceModelFile.open(f'{model}.vvm') as m: s.load_voice_model(m)

out=Path(__file__).resolve().parents[1]/'public/audio/japanese'
data=json.loads(Path('lines.json').read_text(encoding='utf8'))
voices={'metan':2,'takehiro':11,'tsumugi':8,'kotaro':12}
custom={'majika':'マジか？','arere':'あれれー？','honkideiku':'本気で行くぞ！','chichihaha':'父、母','shumide':'趣味でヒーローをやっている者だ。','usodesho':'うそでしょ？'}
def build(voice, key, text, scene, force='--replace' in sys.argv, folder=None, kbps=80):
    style=voices[voice]
    folder=folder or out/voice
    folder.mkdir(exist_ok=True,parents=True)
    path=folder/(key+'.mp3')
    if path.exists() and not force:return
    if scene in ('word','example'):
        q=s.create_audio_query(text,style)
        q.speed_scale=.9 if scene=='word' else .95
        q.intonation_scale=1.03
        print('vocab',key,text,q.kana,flush=True)
    elif scene=='kana':
        t={'ヲ':'オ','ヂ':'ジ','ヅ':'ズ'}.get(text,text)
        # The isolated vowels of the normal Metan style can become breathy.
        if style==2 and t in ('ア','イ','ウ','エ','オ'): style=6
        q=s.create_audio_query_from_kana(t+"'",style)
        m=q.accent_phrases[0].moras[0]
        assert m.pitch and m.vowel not in 'AIUEO',(key,m)
        m.vowel_length=max(m.vowel_length,0.25 if m.consonant else 0.33)
        q.speed_scale=.89
    else:
        if voice=='kotaro':
            style={'ikuzo':34,'nigeru':34,'nandato':34,'urusai':34,'kowai':33,'ureshii':32,'wakuwaku':32,'ganbare':32,'kaizokuou':32}.get(key,style)
        q=s.create_audio_query(custom.get(key,text),style)
        q.speed_scale=.95 if scene!='fight' else 1
        q.intonation_scale=1.16 if scene in ['surprise','fight','feelings','famous'] else 1.03
        if scene=='fight': q.pitch_scale=.018
        print(voice,style,key,text,q.kana,flush=True)
    q.pre_phoneme_length=.064
    q.post_phoneme_length=.112
    with wave.open(io.BytesIO(s.synthesis(q,style))) as f:
        assert f.getframerate()==24000 and f.getnchannels()==1
        x=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(float)
    peak=np.max(abs(x))
    assert peak>500,(key,peak)
    active=x[abs(x)>peak*.035]
    x*=min(27000/peak,5300/np.sqrt(np.mean(active**2)))
    enc=lameenc.Encoder()
    enc.set_in_sample_rate(24000)
    enc.set_channels(1)
    enc.set_bit_rate(kbps)
    enc.set_quality(2)
    path.write_bytes(enc.encode(x.astype('<i2').tobytes())+enc.flush())
    return x.astype('<i2')
for voice in voices:
    for item in data['kana']:build(voice,item['id'],item['kata'],'kana')
    for p in data['phrases']:
        build(voice,p['id'],p['jp'],p['scene'])
        if p.get('polite'):build(voice,p['id']+'-polite',p['polite'],'polite')
    for key,text,*_ in data['words']:
        build(voice,'word-'+key,text,'word')
    for key,text,_ in data['register']:
        build(voice,key,text,'fight' if key=='mate' else 'polite')

# 听词：只用玄野武宏（沉稳男声）生成，词和例句各一个文件，48 kbps 省空间。生成完改写 features/japanese/lib/vocabAudio.ts。
vocab_dir=out/'vocab'
for w in data.get('vocab',[]):
    # 只有假名、又以は/へ开头的词，引擎会当成助词读成「わ/え」，改用片假名。
    say=w['say']
    if say[0] in 'はへ' and all('ぁ'<=c<='ゖ' for c in say): say=''.join(chr(ord(c)+96) for c in say)
    build('takehiro',w['id'],say,'word',folder=vocab_dir,kbps=48)
    build('takehiro',w['id']+'-ex',w['ex'],'example',folder=vocab_dir,kbps=48)
done=[w['id'] for w in data.get('vocab',[]) if (vocab_dir/(w['id']+'.mp3')).exists() and (vocab_dir/(w['id']+'-ex.mp3')).exists()]
manifest=Path(__file__).resolve().parents[1]/'features/japanese/lib/vocabAudio.ts'
text=manifest.read_text(encoding='utf8')
start=text.index('export const VOCAB_AUDIO = new Set<string>([')
end=text.index('])',start)+2
ids=''.join(f"\n  '{i}'," for i in done)
manifest.write_text(text[:start]+'export const VOCAB_AUDIO = new Set<string>(['+ids+('\n' if ids else '')+'])'+text[end:],encoding='utf8')
print('vocab audio:',len(done),'words')
