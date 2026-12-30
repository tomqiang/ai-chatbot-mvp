# 每晚自动备份

数据库每晚整个备份一份，加密后放到 Backblaze B2，和 Upstash、Vercel 都不是一家。三个环境变量都不填就是关着，什么都不做、什么都不显示。

- 谁来叫：`vercel.json` 里的定时任务，每天 11:00 UTC 起的一小时内。免费版不会重试，所以 GitHub 的 `Adventure diary` 每次跑完也顺手叫一声，补没成的那次。一天（西雅图时间）只成一次。
- 看结果：应用总览的「我的数据」下面有一行，写着上次什么时候成功；没成功、停了 36 小时以上，或者一晚上少了一大半，顶上会有提醒。没成功时 GitHub 那边也会标成失败。
- 接口 `GET /api/cron/backup` 要 `CRON_SECRET`，只回一个词：`off`、`done`、`already`、`busy`、`failed`。GitHub 的日志是公开的，原因只写在 Vercel 的日志和应用总览里。

## 钥匙

用的是 [age](https://age-encryption.org) 的格式，两把钥匙一对：

- `age1…` 上锁用，填在 Vercel。拿到它也打不开备份。
- `AGE-SECRET-KEY-1…` 开锁用，只存在自己的密码管理器里。**丢了它，备份谁也打不开。** 不要放进 Vercel、仓库或聊天。

在 `/apps/overview/backup` 做，全在自己的浏览器里，不联网；电脑上装了 age 的话用 `age-keygen` 也一样。换钥匙：做一对新的，换掉 Vercel 里的那把再重新部署。旧备份还是要用旧的私钥开，先留 30 天再丢。

## 设置

1. Backblaze B2 里建一个存储桶：Private，Object Lock 选 Enable（建的时候才好选）。
2. 桶的 Object Lock 设默认保留 30 天；Lifecycle Settings 选只留旧版本 30 天（Keep prior versions for this number of days: 30）。每晚都是同一个文件名 `bubuqishi-backup.age` 的新版本，所以旧的到期自动删，最新的一份永远在；有 Object Lock，30 天内谁拿到钥匙都删不掉。
3. Application Keys 里加一把：只限这个桶，Write Only。
4. Vercel 的 Environment Variables（Production）填三样，再重新部署一次：

| 名字 | 填什么 |
| --- | --- |
| `BACKUP_PUBLIC_KEY` | `age1…` 那把 |
| `BACKUP_B2_KEY_ID` | Backblaze 给的 keyID |
| `BACKUP_B2_KEY` | Backblaze 给的 applicationKey，只显示一次 |

## 里面有什么

默认数据库里的都有，新 app 不用来登记。不带的列在 `features/backup/dump.ts` 的 `SKIP`：手表的登录凭证、双人房间和邀请码、锁、用量统计、调试日志。

放在 Vercel Blob 的照片和游戏文件**不在里面**，数据库里只有它们的地址。

## 恢复

先从 Backblaze 下载文件（Browse Files 里能看到各个版本），把私钥存成一个文本文件，用完删掉。

```bash
# 只看里面有什么
npx tsx scripts/restore-backup.ts bubuqishi-backup.age --key key.txt

# 写回去。只补缺的，已经在的不动
REDIS_URL='…' npx tsx scripts/restore-backup.ts bubuqishi-backup.age --key key.txt --write

# 只恢复一部分，按键的开头挑
REDIS_URL='…' npx tsx scripts/restore-backup.ts bubuqishi-backup.age --key key.txt --only wk: --write
```

加 `--overwrite` 会把备份里有的键整个换成备份里的样子，之后新记的会丢，先想清楚。最好先写到一个新的空数据库看看。手表要重新登录一次。

不用这个脚本也能打开：`age -d -i key.txt bubuqishi-backup.age | gunzip`，是一行一行的 JSON，格式写在 `features/backup/dump.ts` 开头。

### 拿真备份练一次恢复

要本人来做，因为私钥只在自己手里。全程在自己的电脑上，线上数据库只被备份读过，不会被写。大约需要一个装了 Redis 的电脑和这份仓库。**下面每一条命令都写着本机地址，不要换成线上的 `REDIS_URL`。**

1. 在「应用总览 → 我的数据」看上次成功是什么时候。到 Backblaze 的存储桶里看 `bubuqishi-backup.age` 有没有同一天的版本，顺手确认 Object Lock 默认保留和只留旧版本两处都是 30 天。
2. 下载最新的一份，和私钥文本一起放进仓库外面的一个新文件夹，比如 `~/restore-test`。
3. 先只看不写。应列出备份时间和各个应用的条数：

   ```bash
   npx tsx scripts/restore-backup.ts ~/restore-test/bubuqishi-backup.age --key ~/restore-test/key.txt
   ```

4. 另开一个终端，启动一个空的、只在本机、不落盘的数据库：

   ```bash
   redis-server --bind 127.0.0.1 --port 16490 --save "" --appendonly no
   ```

5. 写进去，再数一遍。`dbsize` 应该和第 3 步各项加起来差不多，手表记录还会补回一些对应关系，所以可以多，不该少：

   ```bash
   REDIS_URL=redis://127.0.0.1:16490 npx tsx scripts/restore-backup.ts ~/restore-test/bubuqishi-backup.age --key ~/restore-test/key.txt --write
   redis-cli -p 16490 dbsize
   ```

6. 确认登录凭证没有跟着回来，应该什么都不打印：

   ```bash
   for p in access refresh code web; do redis-cli -p 16490 --scan --pattern "watch:$p:*"; done
   ```

7. 挑一场记得清楚的，和网站上对一下场次、日期和球数。列出手表的每一场，再看其中一场：

   ```bash
   redis-cli -p 16490 --scan --pattern 'watch:*:session:*'
   redis-cli -p 16490 --raw get '<上面列出的一条>'
   ```

8. 在数据库那个终端按 Ctrl+C，数据就没了。删掉下载的备份和私钥文本，私钥只留在密码管理器里。

记下日期、备份时间、总条数和对过的那一场是否一致，不要记内容。私钥打不开、第 5 步变少或第 6 步有输出，都算没通过。

## 用量

每晚把数据库读一遍，算进 Upstash 的流量和命令数。数据库 20 MB 时一个月大约 0.6 GB；快到 250 MB 时大约 7.5 GB，免费版一个月是 10 GB，到那时该升级了。Backblaze 免费 10 GB，30 份加起来不超过就行。

## 测试

`tests/backup.test.ts`。最后一条要真的 Redis，平时会跳过：

```bash
redis-server --port 16482 --save '' &
BACKUP_TEST_REDIS=local REDIS_URL=redis://127.0.0.1:16482/14 npx tsx --test tests/backup.test.ts
```
