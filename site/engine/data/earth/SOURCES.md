# 地球基准资料和存档

- 高程和海深采用 NOAA NCEI 的 ETOPO 2022 v1 60″ 冰面数字地形。全球图网格为 2176 × 1088，赤道附近每格约 18.4 公里。放大地形另用同一数据源的 5 角分采样，4320 × 2160 格，赤道约 9.3 公里。 [ETOPO 2022](https://doi.org/10.25921/fd45-gt74)
- 海岸和主要湖泊采用 Natural Earth 1:10m 数据。海岸与湖岸分别按真实多边形细分为 64 × 64 个小格，赤道采样间距约 287 米。制图细节受原始 1:1000 万比例尺约束。湖泊面积以观测水域范围为准。 [陆地](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) · [湖泊和水库](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/)
- 河流线、河名和自然地貌注记采用 Natural Earth 1:10m 数据。实测几何用于地图显示和河运推演。长江等同名分段共用显示层级，线宽随本次推演的年流量和季节流量变化。汇水与流量由引擎按地形及气候计算。 [河流](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/) · [自然地名](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-physical-labels/)
- 板块边界、分类和运动采用 Bird 的 PB2002 模型。板块多边形由 Hugo Ahlenius / Nordpil 整理，按 ODC Attribution 1.0 使用。 [PB2002 板块模型](https://doi.org/10.1029/2001GC000252) · [地球板块多边形](https://github.com/fraxen/tectonicplates) · [许可](https://opendatacommons.org/licenses/by/1-0/)

- 真实内流终点采用 HydroBASINS v1c 的第 5 级内流汇点多边形。个别水域在汇点多边形外，里海单独按资料核对为内流终点。外流湖在汇流计算中保留下游。 [HydroBASINS](https://www.hydrosheds.org/products/hydrobasins) · [Lehner 与 Grill, 2013](https://doi.org/10.1002/hyp.9740) · [NASA 里海资料](https://science.nasa.gov/earth/earth-observatory/volga-delta-and-the-caspian-sea-2129/)

## 独立地球档案

在地球存档的“导出地球存档”取得 `.planet.zip`。用“导入存档”载入后，档案会独立保存到当前设备。再次打开地球时直接读取这份档案。

ZIP 中的 `world.json` 采用 `planet-forge-earth` 资料格式第 1 版。清单记载网格、投影和七个图层的 SHA-256。地球档案按资料格式识别，独立于世界推演引擎和人文规则的版本。

| 图层 | 保存内容 |
| --- | --- |
| `elevation` | 小端 Float32 米制高程，北到南逐行 |
| `lakes` | 每格一个字节的湖泊掩膜 |
| `plates` | 52 块板块的名称、经纬度、运动、归属栅格和边界线 |
| `geography` | 河流线、河名、湖名、自然地貌标注和内流湖格 |
| `shoreline` | 每条 516 字节的沿岸块，含小端格号和 64 个 64 位海陆掩膜行 |
| `lakeShore` | 同一格式的细分湖岸掩膜 |
| `relief` | 4320 × 2160 个小端 Int16 高程，单位为米，北到南逐行 |
