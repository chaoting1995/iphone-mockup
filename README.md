# iPhone Mockup Studio

把螢幕截圖放進 3D iPhone 外框、旋轉角度，匯出透明 PNG。純前端、零安裝，截圖只留在本機。

## 功能特色

- 在本機上傳螢幕截圖
- 3D 旋轉 iPhone 樣機
- 套用預設角度
- 匯出透明背景 PNG
- 完全在瀏覽器中執行

## 如何啟動

⚠️ 不能直接雙擊 `index.html`（會空白），要用下面方式開。

1. 下載專案並解壓縮
2. 打開「終端機」，輸入 `cd ` 後把資料夾拖進來，按 Enter
3. 執行：

   ```bash
   python3 -m http.server 5173
   ```

4. 瀏覽器開 `http://localhost:5173`

結束按 `Ctrl + C`。Windows 步驟相同（用命令提示字元）。

> 第一次開啟需連網（3D 引擎從 CDN 載入）。
