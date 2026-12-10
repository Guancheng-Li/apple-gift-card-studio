# Apple Gift Card Studio

界面示例（订单号、邮箱、地址与校验码已打码）：

![Gift Card Studio](apple_gift_card.png)

下单后的 Apple Store 通知（订单号与校验码已打码）：

![Apple Store notification](apple_gift_card2.png)

运行在浏览器油猴（Tampermonkey）中的 Apple 美国官网 Email 礼品卡购买助手。浮窗显示在 `www.apple.com` 的所有页面，填写一次资料后自动完成礼品卡、账单、银行卡与下单流程。

当前版本：0.1.1。

> 本项目为非官方工具，与 Apple Inc. 无任何关联。

## 功能

- 浮窗覆盖全部 `www.apple.com` 页面及 `secure.store.apple.com` 结账页。
- 金额范围 **$10–$2,000**，最多两位小数；输入 25/50/100 也按自定义金额填写，不点击官方预设金额按钮。
- 默认只需填写：金额、共用邮箱、持卡人姓名、银行卡；收卡人和发送人姓名随机生成，附言自动生成 64 位校验码。
- 勾选“自定义详细信息”后，可分别填写收卡人/发送人姓名、三个独立邮箱和自定义附言。
- 自动从 meiguodizhi.com 获取并校验美国免税州 Delaware（DE）或 Oregon（OR）的账单地址参考；失败时等待 2–3.5 秒重试，最多 20 次，仍失败则显示“重新获取地址”按钮。
- 提交前弹窗核对全部资料（含自定义详细信息）；确认后自动完成：核对购物袋 → 填写礼品卡 → 加入购物袋 → 普通 Check Out → 访客结账 → 账单与银行卡 → Continue → 核对页 → 勾选 Terms & Conditions → 点击一次 Place Your Order → 轮询 Apple 订单确认。
- 每次页面操作后随机等待 1.0–1.5 秒；金额和表单字段逐字符输入。

**注意：点击“确认提交”会真实提交订单并扣款，提交后无法撤回。脚本只点击一次 Place Your Order，不会自动重试付款。**

## 环境要求

- Chrome / Edge 等 Chromium 浏览器
- Tampermonkey（油猴）扩展
- 可访问的美国 Apple 官网商店
- 可用的美国银行卡；账单地址需与发卡行记录一致

## 安装

### 1. 安装 Tampermonkey

从 Chrome 应用商店安装官方 Tampermonkey 扩展。

### 2. 允许用户脚本

Chrome 138 及以上版本默认禁止扩展运行用户脚本，必须手动打开开关，否则浮窗不会出现：

1. 打开 `chrome://extensions/`。
2. 找到 **Tampermonkey**，点击“详情 / Details”。
3. 打开 **“允许用户脚本 / Allow user scripts”** 开关。
4. 确认 Tampermonkey 的“网站访问权限”包含 `apple.com`（建议“在所有网站上”，或至少包含 `www.apple.com` 与 `secure.store.apple.com`）。

如果看不到该开关，请先开启扩展页右上角的“开发者模式”。

### 3. 安装脚本

任选一种：

- 打开 Tampermonkey 控制台 → 实用工具 → 从文件导入，选择 `apple-giftcard.user.js`；
- 或新建脚本，将 `apple-giftcard.user.js` 全文粘贴后保存；
- 或将 `apple-giftcard.user.js` 拖入 Chrome 窗口，按 Tampermonkey 提示安装。

首次运行会请求访问 `www.meiguodizhi.com` 与 `api.zippopotam.us`（地址生成与邮编校验），请允许。

### 4. 验证安装

打开 <https://www.apple.com/shop/buy-giftcard/giftcard/>，页面右侧应出现 “Gift Card Studio” 浮窗。

## 使用方法

1. 打开 Apple 美国官网任意页面（推荐礼品卡页面）。
2. 在浮窗填写：
   - 金额（10–2000，支持小数）
   - 邮箱（收卡、发送、联系共用）
   - 持卡人 First Name / Last Name
   - 卡号、有效期 MMYY、CVV
3. 如需自定义收卡人/发送人姓名、独立邮箱或附言，勾选“自定义详细信息”。
4. 点击“一键提交”，在弹窗核对全部资料（含自定义详细信息）后点“确认提交”；点“取消”返回编辑。
5. 脚本自动获取并填入美国免税州 Delaware（DE）或 Oregon（OR）的账单地址参考，依次完成礼品卡、购物袋、访客结账、银行卡填写，并在核对页勾选 Terms & Conditions、提交一次 Place Your Order。
6. 浮窗显示 Apple 返回的订单号，或失败原因。

遇到验证码、3-D Secure 或银行验证时，需要在 Apple 页面手动完成。

## 安全说明

- 本插件为纯前端用户脚本，不依赖本地服务或模型 API。
- 表单信息仅用于本次购买流程，不会上传至任何服务器或第三方位置；任务结束后自动清除。
- 卡号、有效期与 CVV 不写入日志，仅在当前标签页内暂存，填入 Apple 后立即删除。
- 网络请求仅限 Apple 页面、`www.meiguodizhi.com` 与 `api.zippopotam.us`。
- 建议安装前使用 AI Agent 或人工方式审阅脚本源码，确认安全后再使用。

## 免责声明

- 本项目为非官方工具，与 Apple Inc. 无任何关联。
- 本插件仅执行页面自动化填写与提交，不参与支付结算、礼品卡兑换或任何资金流转。
- “一键提交”会真实下单并扣款；自动化操作可能违反 Apple 网站条款或触发风控，导致订单失败、账号受限或资金损失。
- 自动填入的 Delaware（DE）/ Oregon（OR）免税州地址仅供参考，不能证明街道可投递、符合实际税务条件或与银行卡账单匹配。
- 使用本插件即表示你已理解并接受：由此产生的一切风险与法律责任由使用者自行承担。
- 收到礼品卡后，请尽快完成充值或兑换。

## 文件

- `apple-giftcard.user.js` — 油猴脚本（安装文件）
- `apple_gift_card.png` — 界面截图（订单号、邮箱、地址与校验码已打码）
- `apple_gift_card2.png` — Apple Store 通知截图（订单号与校验码已打码）
- `LICENSE` — MIT
