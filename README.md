# Pelagic — 馬爾地夫 3D 水肺潛水與海洋生態模擬器

互動式馬爾地夫環礁 3D 海洋與水肺潛水模擬網頁，結合即時水面波動、海底折射焦散、水下斯涅爾窗、季節洋流與本機時間動態生態系統，支援 **WebGPU** 與 **CPU 物理引擎** 雙模式即時切換，並可純靜態部署至 GitHub Pages。

## 主要功能

- **馬爾地夫季節與使用者本機時間動態生態**
  - 自動讀取使用者目前月份與本機時間，切換 **東北乾季（12–4 月）** 與 **西南季風（5–11 月）**，並支援手動切換清晨、白天、黃昏、夜潛與 24 小時滑桿。
  - **12 種馬爾地夫明星海洋生物**：珊瑚礁鬼蝠魟（*Mobula alfredi*）、鯨鯊（*Rhincodon typus*）、灰礁鯊（*Carcharhinus amblyrhynchos*）、白鰭礁鯊（*Triaenodon obesus*）、黑鰭礁鯊（*Carcharhinus melanopterus*）、斑點鷹魟（*Aetobatus narinari*）、玳瑁（*Eretmochelys imbricata*）、綠蠵龜（*Chelonia mydas*）、蘇眉魚／曲紋唇魚（*Cheilinus undulatus*）、護士鯊／鏽色鬚鯊（*Nebrius ferrugineus*）、雙髻鯊／鎚頭鯊（*Sphyrna lewini*）、藍點箱魟（*Taeniura lymma*）。
  - 隨季節與時段呈現真實生態行為：西南季風白天浮游生物豐富時吸引鬼蝠魟清潔站群聚與鯨鯊濾食；乾季能見度高時水道可見成群灰礁鯊與 V 字編隊斑點鷹魟；乾季清晨日出前後於拉斯杜外海懸崖上浮雙髻鯊；白鰭礁鯊與護士鯊白天靜臥沙地，黃昏與夜潛轉為活躍獵食。
- **雙運算引擎即時切換（WebGPU / CPU）**
  - **WebGPU 模式**：採用 Three.js `WebGPURenderer` 與 TSL 節點著色器於 GPU 運算 6 階 Gerstner 海浪、互動式高度場波紋、海面菲涅爾反射、水下斯涅爾窗（Snell's Window）與色散焦散光影。
  - **CPU 物理模式**：於 CPU 即時解算 2D 波動方程高度場、多階海浪網格頂點與法線，以及光線折射焦散貼圖，支援一般裝置與軟體圖形相容渲染。
- **水肺潛水 HUD 與觀測日誌**
  - 即時顯示深度、水壓（ATA）、氣瓶殘壓、馬爾地夫水溫、季節、時段與 FPS。
  - **觀測日誌面板**：即時列出 12 種明星生物與深海沉船的目前行為、觀察區域與距離；點擊活躍生物自動鎖定鏡頭追蹤（支援滑鼠拖曳 360° 環繞與滾輪縮放），點擊未出沒生物可一鍵切換至對應季節與時段。
  - 支援夜潛自動開啟探照手電筒（`F`）、程序生成水下水聽器與呼吸氣泡音效，以及海面點擊 / `Shift + 拖曳` 繪製擴散漣漪。

## 本機開發與建置

```bash
npm install --legacy-peer-deps
npm run dev
npm run build
```

## GitHub Pages 靜態部署

本專案已配置 `vite.config.ts` 的相對路徑（`base: './'`）及 `.github/workflows/deploy-pages.yml`，推送至 `main` 分支即可自動建置並發布至 GitHub Pages。
