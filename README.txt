玖莉安的小站 · 多页面版

请解压完整压缩包，保持 assets 文件夹和 5 个 HTML 文件的相对位置不变。
使用浏览器打开 index.html，即可通过顶部导航访问其他页面；也可整目录部署到静态主机。

  index.html    首页
  about.html    关于我（原来的三张卡片、邮箱、实时状态）
  roadmap.html  路线图
  games.html    游戏预留页（不含小游戏）
  faq.html      问答

如需修改公共导航或页脚，编辑 _shared/nav.html / _shared/footer.html，
然后在本目录运行 python3 sync-shared.py 来同步到全部页面。
交付的 HTML 已经同步好，打开与部署时不需要运行 Python 或启动构建。
公共样式与脚本位于 assets，原有前端访问检测单独保存在 assets/guard.js。
