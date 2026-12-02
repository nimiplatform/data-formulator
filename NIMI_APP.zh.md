# Data Formulator

从一张表开始提问、比较图表，并沿着分析记录追问。首次使用可以打开内置电影数据，选择要比较的字段，再询问各组数据的差异。打开之前的图表可以从该处继续探索，也可以把结果整理成报告。

## 模型和数据

在 Nimi 中选择支持工具调用的文本模型。如果要从截图提取表格，还需要模型支持图片输入。模型会收到问题和相关的数据样本、图表上下文或图片。选择云端模型时，这些内容会发送给已配置的模型服务。导出前请对照原始数据核对计算结果和图例。

桌面工作区按目录分别保存导入的表和已保存的会话。macOS 的数据目录是 `~/Library/Application Support/Data Formulator/workspaces/`，Windows 的数据目录是 `%APPDATA%/Data Formulator/workspaces/`。网页草稿使用当前浏览器的存储空间。桌面开发版和安装版使用各自的配置目录，跨配置迁移时请导出会话。请在主 PC 配置数据库和云存储连接，部分数据服务需要登录。使用网页伴生端时，主 PC 和 Data Formulator 需要保持运行，并在 Nimi Home 允许相应的工作区操作。

Data Formulator 由微软研究院的 Chenglong Wang、Dan Marshall 和其他贡献者开发，采用 MIT 许可证。遇到问题可以联系[项目支持](https://github.com/nimiplatform/data-formulator/issues)。
