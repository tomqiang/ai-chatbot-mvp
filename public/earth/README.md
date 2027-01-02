# 地球时间轴数据

`plates.json` 由悉尼大学 EarthByte 团队维护的 [GPlates Web Service](https://gwsdoc.gplates.org/) 生成的结果加工而成。EarthByte 团队制作的数据采用 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 许可，详见其[数据说明](https://www.earthbyte.org/gplates-2-5-software-and-data-sets/)。

模型采用 [Müller et al. (2022), Solid Earth 13, 1127–1159](https://doi.org/10.5194/se-13-1127-2022)。按默认参考系，从今天至 200 Ma 每隔 20 Ma 取一帧，共 11 帧。

在仓库根目录运行 `node scripts/earth-data.mjs` 即可从公开服务重新生成。传入已有的缓存目录可复用原始响应。网页只加载处理后的站内文件。

- [海岸线](https://gwsdoc.gplates.org/reconstruction/reconstruct-coastlines/)采用随板块移动的现代轮廓。只保留较大的外环，按刚性旋转匹配各帧，再简化、量化为单位向量的十万倍。旋转采用四元数插值，缺少相邻匹配的片段按最近帧显示。地质年代的海平面、气候和真实海陆边界不在模型内。
- [地理坐标](https://gwsdoc.gplates.org/reconstruction/reconstruct-points/)以 12 个现代城市的经纬度为输入。相邻年代间按经纬度插值，城市名称仅用作地标。
- 分期参考[国际地层委员会](https://stratigraphy.org/chart/)，故事参考美国地质调查局的[中生代](https://www.usgs.gov/youth-and-education-in-science/mesozoic)和[喜马拉雅山](https://pubs.usgs.gov/gip/dynamic/himalaya.html)介绍。纹理、光照和未来灯塔场景为艺术示意。
