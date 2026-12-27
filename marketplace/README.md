# BTCInn Marketplace 测试上架记录

`projects/` 是已审核入库的项目资料，保留主理人提交的快照。审核方在本目录按标的代码维护独立的交易展示记录。

- 没有记录时，公开目录输出 `marketplace.status: "unlisted"`。
- `source` 必须匹配同名项目文件的 Issue 编号及快照摘要。
- `issuance` 填已核验的 Spark 或 Lightning。记录原发行资产标识 `assetId` 及匹配的 FullOn 测试网入金合约和精度。
- 审核方确认上线后才设置 `status: "listed"`。交易页还会确认 TrueDEX 交易对处于启用状态。设回 `unlisted` 会从 BTCFi 交易列表中移除该标的。

GitHub Actions 在合并至测试目录主线后，把已校验的记录合并进 `registry` 分支的公开索引。
