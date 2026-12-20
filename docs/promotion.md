# TabDock 和 ClassSnip 推广统计

## 生成链接

在官网仓库根目录执行以下命令。生成链接和空表不联网。将运营文件放在 Git 忽略的 `.studio-local/` 目录，避免放进 Hugo 发布目录或提交订单资料。

```sh
mkdir -p .studio-local
python3 scripts/studio-report.py --links > .studio-local/links.csv
```

按产品和投放位置选择 CSV 的 `url` 列。比如 ClassSnip 的 Tailwind 社区用 `reddit-tailwind`，TabDock 的 Arc 社区用 `reddit-arc`。使用完整网址，保留三个参数。链接可在不同帖子中复用，同一标签下的流量合并统计。需要区分新活动时，先在[渠道表](../data/promotion.json)添加唯一的渠道名及三元组，再构建、测试和更新官网。保留历史标签和事件路径，以便查旧数据。

- 官网使用完整匹配的 `utm_source`、`utm_medium`、`utm_campaign`。无标签计入 `untagged`，缺项、重复或不匹配计入 `other`，不会猜测来源。
- 从首页、目录进入产品页时保留已识别的标签。Chrome 商店按钮带上已识别的标签，其他流量用官网来源。可在 [Chrome 商店后台的曝光报告](https://developer.chrome.com/blog/cws-analytics-revamp)核对来源、媒介和活动下的商店详情页访问。Creem 购买地址保持原样。
- 扩展设置中的升级链接使用 `extension / product / upgrade` 并保留 `#pricing`。它表示本次访问从升级入口进入，无法还原用户最初安装时的渠道。该标签要等用户更新扩展后才会出现。直接访问旧版价格锚点仍归入 `untagged`。

### 开发者周刊

Tailwind Weekly、Frontend Focus 和 Console.dev 分别使用 `tailwindweekly`、`frontendfocus` 和 `consoledev` 作为渠道名与 utm_source。共用 `newsletter` 媒介和 `tool_tip` 活动。用上面的脚本生成产品页链接，直达视频时在完整查询串后追加 `#video`。

上线后再使用新链接。编辑预览、读者访问和转发可能共用同一标签。若编辑删除参数，无法据此确认来源。商店按钮点击不代表安装，demo 记录交互示例，不代表视频播放。

## 生成报表

按 UTC 日期统计，起止日期均包含，最长 31 天。下面以一周为例。根据实际启用日期替换区间，数据不会追溯补录。模板只需创建一次，请避免覆盖已填写的文件。

```sh
python3 scripts/studio-report.py 2026-12-19 --through 2026-12-25 --template > .studio-local/outcomes-20261219.csv
python3 scripts/studio-report.py 2026-12-19 --through 2026-12-25 --funnel --dry-run
```

官网更新后，在本机环境设置 `CF_ZONE_ID` 和只读 `CF_API_TOKEN`，权限为对应站点的 Zone Analytics Read。下面的命令会读取 Cloudflare，按天分批查询，汇总整个区间。没有人工核对结果时省略 `--outcomes`。凭据和本地表格内容都不进入站点，核对数字只在本地合并。

```sh
python3 scripts/studio-report.py 2026-12-19 --through 2026-12-25 --funnel \
  --outcomes .studio-local/outcomes-20261219.csv > .studio-local/report-20261219.csv
```

| 字段 | 解释 |
| --- | --- |
| view | 产品页脚本执行次数，刷新会重新计数 |
| demo | 交互过官网演示的页面次数 |
| pricing | 价格卡片进入视口的页面次数 |
| store | 点击前往 Chrome 商店的页面次数 |
| pro | 点击前往 Creem 结账的页面次数 |
| *_per_view_pct | 对应动作次数除以 view 的百分比，分母为零时留空 |

每次加载产品页，每类动作最多一次。各动作独立，访客可以跳过演示直接购买。原有命令 `python3 scripts/studio-report.py YYYY-MM-DD` 仍显示全站原始请求，含产品目录直接跳转及重复点击，不能与新报表相加。浏览器拦截、DNT、GPC、机器人、采样和跨日访问都会影响计数。结果不能代表独立人数。部署后先验证计数路径返回 200，再核对次日数据。

### 核对产品实际结果

每日每款产品一行，仅填非负整数。未核实留空，确认没有填 0。不要复制订单号、许可证、邮箱或原始导出。手动核对项仅出现在产品 `total` 行，区间内缺一天则该项留空。不要把全产品的安装或收入按点击占比拆分到渠道。

| 字段 | 来源与口径 |
| --- | --- |
| store_views、installs、uninstalls | Chrome 后台的详情页浏览、安装和卸载次数。按后台报告日核对统计时区及延迟 |
| trials、repeat_48h | 自愿反馈中确认完成核心操作的人数，以及其中 48 小时后确认复用的人数。均按首次试用日记，复用尚未核实留空 |
| paid_orders | Creem 真实付费订单，按原支付日去重。排除测试、零元、未完成、全额退款及撤销订单。后续退款需回填原日 |

## 本地回归

Python 测试模拟计数返回。浏览器测试使用已安装的 Chrome 和 Playwright Core，独立配置中拦截页面请求，仅读取临时构建。普通 localhost 预览不发送事件。

```sh
python3 -B tests/test_studio_report.py -v
site_dir="$(mktemp -d)"
hugo --environment production --destination "$site_dir"
NODE_PATH="$PWD/../stylesnip/node_modules" node tests/promotion.cjs "$site_dir"
```
