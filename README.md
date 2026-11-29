# Pelagic — 馬爾地夫 3D 水肺潛水、多尼船與海洋生態模擬器

**線上體驗（GitHub Pages）**：https://fritingo.github.io/pelagic-scuba-3d/  
**原始碼倉庫**：https://github.com/Fritingo/pelagic-scuba-3d

Pelagic 是一個純前端、無需後端伺服器的 3D 海洋物理與馬爾地夫水肺潛水互動網頁。融合 [jeantimex/threejs-water](https://github.com/jeantimex/threejs-water) 的 2D 波動方程高度場互動／光線折射焦散，以及 [humpalumps/ultra-water](https://github.com/humpalumps/ultra-water) 的多階 Gerstner 湧浪與次表面散射光學，支援 **WebGPU（TSL 節點著色器）** 與 **CPU 物理引擎（WebGL2）** 即時熱切換，並內建可與水面雙向物理互動的**馬爾地夫多尼潛水船**與**隨季節及使用者本機時間動態出沒的 12 種明星海洋生物**。

---

## 一、技術棧與使用套件（用到哪些）

| 類別 | 技術 / 套件 | 用途說明 |
| :--- | :--- | :--- |
| **前端框架** | React `19.0.1` + TypeScript `7.0.2` | 元件化潛水 HUD、觀測日誌詳細資訊卡與引擎狀態管理 |
| **建置工具** | Vite `8.3.0` + esbuild `0.28.0` | 相對路徑（`base: './'`）純靜態打包，直接相容 GitHub Pages |
| **樣式系統** | Tailwind CSS `4.3.3` + `lucide-react` | 低遮蔽深海儀表板 HUD、控制列與圖示（避免 `backdrop-filter` 影響 WebGL 效能） |
| **3D 渲染核心** | Three.js `0.187.0`（`three`、`three/webgpu`、`three/tsl`） | `WebGPURenderer` + TSL 節點材質、`WebGLRenderer`、`InstancedMesh`、`RoomEnvironment` + `PMREMGenerator` |
| **水體物理引擎** | 自研 `CpuWaterEngine`（TypedArray 2D PDE + 6 階 Gerstner） | 128×128 固定 60Hz 波動方程高度場、CPU 網格頂點/法線解算與色散焦散貼圖 |
| **水下音效合成** | 原生 Web Audio API（`AudioContext`、BiquadFilter、NoiseBuffer） | 100% 程式碼即時合成深海水聽器低頻流聲、水肺調節器吸吐氣與水面濺水音效 |
| **程序材質生成** | HTML5 Canvas 2D API（`CanvasTexture` + `DataTexture`） | 零外部圖片 404，即時繪製珊瑚沙、腦珊瑚、鯨鯊斑點、海龜背甲、多尼船柚木甲板等貼圖 |
| **CI/CD 部署** | GitHub Actions + GitHub Pages (`deploy-pages@v4`) | 推送至 `main` 分支自動執行 `npm install --legacy-peer-deps` 與 `npm run build` 並發布 |

---

## 二、專案目錄與模組架構

```text
├── .github/workflows/deploy-pages.yml   # GitHub Pages 自動建置部署工作流程
├── index.html                           # 靜態入口與頁面中繼資料
├── vite.config.ts                       # Vite 靜態相對路徑 (base: './') 設定
└── src/
    ├── App.tsx                          # 頂層狀態協調（季節、時間、鏡頭預設、生物資訊卡、雙引擎切換）
    ├── types/
    │   └── simulation.ts                # 引擎能力、潛水遙測、季節/時段演算法與型別定義
    ├── data/
    │   └── maldivesSpeciesCatalog.ts    # 馬爾地夫 12 種明星生物與沉船之單一資料來源圖鑑
    ├── components/
    │   └── DiveHud.tsx                  # 潛水電腦頂欄、觀測日誌詳細資訊卡、可折疊底部控制列
    └── simulation/
        ├── OceanSceneController.ts      # 核心生命週期：雙渲染器熱切換、攝影機運動學、光照霧化與輸入
        ├── cpuWaterEngine.ts            # 128×128 2D 波動 PDE、6 階 Gerstner 波與 CPU 光線折射焦散
        ├── oceanShaders.ts              # WebGPU TSL 與 WebGL GLSL 雙套海面/海底/天空/體積光柱著色器
        ├── diveBoat.ts                  # 可控制馬爾地夫多尼潛水船：船殼建模、四點浮力與雙向尾浪耦合
        ├── terrain.ts                   # 環礁海底地形高度場函式與全部程序化 Canvas 貼圖產生器
        ├── maldivesSpecies.ts           # 鯨鯊、鷹魟、三種礁鯊、護士鯊、雙髻鯊、蘇眉魚、藍點箱魟 3D 模型
        ├── ecosystem.ts                 # 12 種生物季節/時段排程、Boids 魚群、珊瑚礁、海草、浮游生物與氣泡
        └── audio.ts                     # 程序化水下水聽器、呼吸氣泡與水面水花音效引擎
```

---

## 三、關鍵功能實現原理（如何做的）

### 1. 雙運算引擎即時切換（WebGPU / CPU 模式）
`OceanSceneController` 將物理模擬、生態動畫與渲染後端完全解耦，透過統一的 `RendererAdapter` 介面在執行期間無縫重建並切換：
- **WebGPU 模式**：初始化 `THREE_WEBGPU.WebGPURenderer`，搭配 `oceanShaders.ts` 中的 **Three.js Shading Language (TSL)** 節點著色器，將 6 階 Gerstner 波位移、法線微擾、高度場漣漪採樣、海面光學與雙層色散焦散直接交由 GPU 平行運算。若瀏覽器不支援原生 WebGPU，會優雅回退至 WebGPU Node（WebGL2 後端）或 CPU 模式。
- **CPU 物理模式**：使用 `THREE.WebGLRenderer` 搭配客製化 GLSL 著色器，每幀由 `CpuWaterEngine` 在 CPU 端直接計算 6 階 Gerstner 頂點座標、解析法線、波峰/尾浪泡沫屬性 `aFoam`，並將光線依 RGB 不同折射率（IOR 0.96 / 1.00 / 1.05）投射至 64×64 雙線性累加緩衝區，即時輸出色散焦散 `DataTexture`。
- **效能與記憶體保護**：動畫迴圈內所有 `Vector3`、`Matrix4`、`Quaternion`、`Color` 皆預先在模組頂層配置（Zero-GC）；偵測到軟體 WebGL（如 SwiftShader/llvmpipe）時自動以 `fenceSync` 輪詢節流避免鎖死主執行緒。

### 2. 海面波動、水下斯涅爾窗與海底焦散
- **2D 波動方程高度場（Inspired by `jeantimex/threejs-water`）**：`CpuWaterEngine` 維護 `128×128` 雙緩衝高度場（覆蓋中心 `100m × 100m` 海域），以固定 `60Hz` 步長解算離散波動方程並加上邊界阻尼，將高度 $h$ 與梯度 $(\partial h/\partial x, \partial h/\partial z)$ 編碼成 RGBA `DataTexture`，同時驅動 WebGPU 與 CPU 兩套渲染器。
- **多階方向性湧浪與光學（Inspired by `humpalumps/ultra-water`）**：疊加 6 組不同波長（2.3m～34m）、方向與陡度的 Gerstner 波；水面上呈現菲涅爾天空反射、波峰青綠色次表面散射（SSS）、太陽高光與白沫；潛入水下後依水的折射率（$n=1.333$、臨界角約 $48.6^\circ$）呈現抬頭可見的**斯涅爾窗（Snell's Window）**與窗外銀藍色**全內反射（TIR）**，並隨深度套用 Beer-Lambert 指數吸收霧化。

### 3. 可控制馬爾地夫多尼潛水船與水面雙向互動
`diveBoat.ts` 建構了一艘具馬爾地夫特色的傳統木造多尼潛水船（Maldives Dhoni），包含放樣（Lofted）尖艏平艉船殼、紅色防污船底、彎曲船首斜桅、柚木甲板、駕駛艙與聯動轉向木舵輪、遮陽棚、6 支黃色水肺氣瓶架、船尾跳水平台與下水梯、夜航自動點亮桅燈，以及潛入水下可見的旋轉黃銅螺旋槳與方向舵。
- **四點波浪浮力物理**：每幀向 `CpuWaterEngine.sampleOceanHeight` 採樣船首、船尾、左舷、右舷 4 個浮力探點，結合彈簧阻尼垂盪（Heave）、波浪俯仰（Pitch）＋加速抬頭、波浪橫搖（Roll）＋轉舵傾側（Heel）。
- **雙向高度場耦合**：船隻航行時，每 45ms 透過 `injectDisplacement` 於船首推起正向**船首波峰**、於船腹壓出負向**船體波谷**，並於左右艉舷注入對稱的 **V 字凱爾文尾浪（Kelvin Wake）**，搭配 96 顆 `InstancedMesh` 尾流泡沫粒子；即便停泊晃動也會因垂盪速度激起同心漣漪。此波紋同時反映在海面泡沫與海底折射焦散上；在駕船模式也能直接點擊「從船尾入水下潛」，伴隨濺水波紋與氣泡群跳入珊瑚礁。

### 4. 馬爾地夫季節、使用者本機時間與 12 種明星海洋生物
系統啟動時自動讀取 `new Date()` 的月份與本機時間（亦可手動切換季節、時段按鈕或 24 小時滑桿），並依季節調整海流能見度、浪高、浮游生物密度與日夜光影（清晨暖金、白天碧藍、黃昏橘金、夜潛銀藍月光＋自動開啟高亮度潛水手電筒）。

所有生物資料統一維護於 `src/data/maldivesSpeciesCatalog.ts`，供 3D 生態模擬與 HUD 觀測日誌詳細資訊卡共用：

| 生物名稱 | 學名 | 出沒季節與時段模擬規則 | 3D 行為特色 |
| :--- | :--- | :--- | :--- |
| **珊瑚礁鬼蝠魟** | *Mobula alfredi* | 5–11 月西南季風白天 3 隻聚集，乾季白天 1 隻，夜間隱沒 | 清潔站盤旋濾食、雙節翼面波浪拍動 |
| **鯨鯊** | *Rhincodon typus* | 5–11 月白天表層濾食，乾季正午偶見，夜間隱沒 | 大型流線體型、程序生成白色斑點與條紋 |
| **灰礁鯊** | *Carcharhinus amblyrhynchos* | 全年可見；12–4 月乾季水道 3 隻成群頂流，雨季 1 隻 | 尾鰭黑邊、外礁水道高速巡邏 |
| **白鰭礁鯊** | *Triaenodon obesus* | 全年可見（晝伏夜出） | 白天趴臥白沙地休息，黃昏／夜潛成群穿梭礁盤獵食 |
| **黑鰭礁鯊** | *Carcharhinus melanopterus* | 全年白天可見 | 魚鰭鮮明黑尖，於淺灘白沙潟湖快速巡游 |
| **斑點鷹魟** | *Aetobatus narinari* | 12–4 月乾季 3 隻 V 字編隊飛行，雨季 1 隻，夜間隱沒 | 鴨嘴吻部、白點背紋與細長尾鞭 |
| **玳瑁** | *Eretmochelys imbricata* | 全年可見 | 鷹喙尖嘴、琥珀玳瑁背甲，白天礁壁覓食、夜間凹處休眠 |
| **綠蠵龜** | *Chelonia mydas* | 全年可見 | 圓潤大型背甲，白天海草床慢游、夜間靜臥礁石 |
| **蘇眉魚（曲紋唇魚）** | *Cheilinus undulatus* | 全年白天可見 | 顯著額頭隆起與藍綠迷宮紋，水道口巡邏 |
| **護士鯊（鏽色鬚鯊）** | *Nebrius ferrugineus* | 全年可見（黃昏與夜潛最活躍） | 吻部感官觸鬚，白天疊臥沙地午睡、傍晚至夜間活躍覓食 |
| **雙髻鯊（鎚頭鯊）** | *Sphyrna lewini* | **12–4 月東北乾季 × 清晨日出前後（05:00–08:00）** | T 字鎚狀頭部掃描游動，於拉斯杜外海深藍懸崖上浮 |
| **藍點箱魟** | *Taeniura lymma* | 全年白天可見 | 黃綠體盤佈滿螢光藍點與尾側藍紋，貼地滑行於礁沙交界 |

此外場景還包含 **180 隻 Boids 群游熱帶魚群**（遇到潛水員會自然閃避分散）、深海發光海月水母、多種類型珊瑚礁、搖曳海草林、石灰岩拱門與 `-18m` 環礁深海沉船。

### 5. 觀測日誌、詳細資訊卡與鏡頭鎖定追蹤
- 點擊「觀測日誌」中任一物種，右上角立即展開從 `MALDIVES_SPECIES_CATALOG` 調用資料的**詳細資訊卡**（顯示學名、分類、主要出沒區域、出沒季節與時段、生態習性、體型、棲息深度及即時距離／行為）。
- 若目標目前處於出沒時段，鏡頭會自動切換至無延遲的 360° 環繞鎖定追蹤（因每幀先更新生態位置再計算鏡頭，消除 1 幀追焦遲滯）；若目標非目前時段，可於資訊卡中點擊**「切換時令並追蹤」**一鍵跳轉至對應季節與時段觀察。

---

## 四、操作說明

| 模式 | 操作方式 | 功能說明 |
| :--- | :--- | :--- |
| **自由潛水模式** | `W / A / S / D` 或方向鍵 | 前後左右潛游（附流體阻尼） |
| | `Space` / `E`、`Shift` / `Q` / `C` | 上浮 / 下潛 |
| | 滑鼠拖曳 / 滾輪 | 環顧四周 / 前後輕推游動 |
| **駕船巡航模式** | `W / S` 或 `↑ / ↓` | 多尼船前進油門 / 倒船 |
| | `A / D` 或 `← / →` | 左轉舵 / 右轉舵（帶轉彎傾側與 V 字尾浪） |
| | `Space` | 船頭激浪與擴散水波 |
| | 滑鼠拖曳 / 滾輪 / `Shift + 拖曳` | 環繞船隻 / 縮放 / 直接在水面繪製波紋 |
| **目標鎖定模式** | 滑鼠拖曳 / 滾輪 | 360° 環繞觀察生物 / 調整追蹤距離 |
| | `Esc` 或按 `WASD` | 解除鏡頭鎖定並關閉資訊卡 |
| **全域快捷鍵** | `F` / `H` | 開關潛水探照手電筒 / 收合展開控制列 |

---

## 五、本機開發與靜態部署

### 本機執行
```bash
npm install --legacy-peer-deps
npm run dev       # 啟動本機開發伺服器 (http://localhost:3000)
npm run lint      # TypeScript 型別檢查 (tsc --noEmit)
npm run build     # 產出靜態網站至 dist/
```

### GitHub Pages 自動部署
本專案於 `vite.config.ts` 設定 `base: './'`，並配置 `.github/workflows/deploy-pages.yml`。每次推送至 `main` 分支後，GitHub Actions 會自動安裝相依套件、建置靜態檔案並發布至 GitHub Pages。
