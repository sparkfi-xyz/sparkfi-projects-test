# BTCInn Marketplace 测试上架记录

`projects/` 是已审核入库的项目资料，保留主理人提交的快照。审核方在本目录按标的代码维护独立的交易展示记录。

- 没有记录时，公开目录输出 `marketplace.status: "unlisted"`。
- `source` 必须匹配同名项目文件的 Issue 编号及快照摘要。
- `issuance` 填已核验的 Spark 或 Lightning。记录原发行资产标识 `assetId` 及匹配的 FullOn 测试网入金合约和精度。
- 审核方确认上线后才设置 `status: "listed"`。交易页还会确认 TrueDEX 交易对处于启用状态。设回 `unlisted` 会从 BTCFi 交易列表中移除该标的。

GitHub Actions 在合并至测试目录主线后，把已校验的记录合并进 `registry` 分支的公开索引。

主理人可以选择是否在标的公开介绍页露出参与入口。经审核后，在同一条上架记录中填写可选的 `participation`：

- `powerPackage` 填 `view` 或 `purchase`，分别表示引导到 Space 查看或认购。请勿在上架记录中填写邀请码、客户信息、私域库存或报价。Space 仍按自身规则验证会员及购买资格。
- `curve` 填 `{"id":"场次的链上编号","issuer":"发行账户"}`。审核时核对场次和该标的的测试网资产；页面读取场次时核对编号、发行账户、币种和精度。该入口复用现有曲线认购流程。
- 不设置 `participation` 时只展示介绍。删除对应选项可撤下入口。TrueDEX 上架状态独立设置。
