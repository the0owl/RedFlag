#!/usr/bin/env python
"""Discover and verify Terms-of-Service URLs for the most popular websites.

Input : tranco_top.csv  (rank,domain)
Output: results.jsonl   (one JSON record per domain, written incrementally)

Method per domain:
  1. GET the homepage (browser-like UA, follow redirects).
  2. Scan every <a> for terms-of-service signals in href + link text
     (English + major localised variants). Score and rank candidates.
  3. Verify the best candidate with a real GET: must return 200, be HTML,
     and contain terms-like body text (kills soft-404s / marketing pages).
  4. If no link worked, probe well-known paths (/terms, /tos, /legal/terms...).
  5. Site name from og:site_name -> <title> (cleaned) -> domain.
"""
import concurrent.futures as cf
import gzip
import html
import io
import json
import os
import re
import socket
import sys
import time
import threading
import urllib.parse as up

import requests
from requests.adapters import HTTPAdapter

requests.packages.urllib3.disable_warnings()

HERE = os.path.dirname(os.path.abspath(__file__))
IN_CSV = os.environ.get("INPUT") or os.path.join(HERE, "tranco_top.csv")
OUT = os.path.join(HERE, "results.jsonl")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36")
# A partial header set gets 400/403 from Meta, Amazon, Cloudflare-fronted sites.
# The full navigation-request set is what makes those return real HTML.
HEADERS = {
    "User-Agent": UA,
    "Accept": ("text/html,application/xhtml+xml,application/xml;q=0.9,"
               "image/avif,image/webp,*/*;q=0.8"),
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "sec-ch-ua": '"Chromium";v="127", "Not)A;Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
}

# ---------------------------------------------------------------- filtering
# Pure infrastructure / CDN / DNS / telemetry / ad-serving endpoints: these are
# high-traffic DNS names, not websites a person visits.
INFRA_EXACT = {
    "gtld-servers.net", "root-servers.net", "nstld.com", "in-addr.arpa",
    "gstatic.com", "googleapis.com", "googleusercontent.com", "ggpht.com",
    "googlevideo.com", "google-analytics.com", "googletagmanager.com",
    "googlesyndication.com", "doubleclick.net", "googleadservices.com",
    "app-measurement.com", "gvt1.com", "gvt2.com", "1e100.net",
    "akamai.net", "akamaiedge.net", "akadns.net", "akamaized.net",
    "edgekey.net", "edgesuite.net", "akastat.io", "akamaihd.net",
    "fbcdn.net", "facebook.net", "fbsbx.com", "whatsapp.net", "cdninstagram.com",
    "cloudfront.net", "amazonaws.com", "aws.dev", "awsstatic.com",
    "azureedge.net", "azurewebsites.net", "azure-dns.com", "trafficmanager.net",
    "cloudapp.net", "windows.net", "windowsupdate.com", "msftncsi.com",
    "msedge.net", "msecnd.net", "aadrm.com", "msftconnecttest.com",
    "office365.com", "outlook.office365.com", "sharepointonline.com",
    "domaincontrol.com", "registrar-servers.com", "dnsmadeeasy.com",
    "worldnic.com", "name-services.com", "ui-dns.com", "ui-dns.org",
    "ezviz7.com", "tplinkcloud.com", "tplinkdns.com", "xiaoyi.com",
    "hicloud.com", "dbankcdn.com", "hicloud.net", "vivo.com.cn",
    "ntp.org", "pool.ntp.org", "cloudflare-dns.com", "cloudflareinsights.com",
    "cloudflarestream.com", "workers.dev", "pages.dev", "cdn77.org",
    "fastly.net", "fastlylb.net", "llnwd.net", "footprintdns.com",
    "sentry.io", "crashlytics.com", "bugsnag.com", "newrelic.com",
    "scorecardresearch.com", "adnxs.com", "casalemedia.com", "rubiconproject.com",
    "pubmatic.com", "criteo.com", "criteo.net", "taboola.com", "outbrain.com",
    "3lift.com", "openx.net", "smartadserver.com", "adsrvr.org", "bidswitch.net",
    "demdex.net", "omtrdc.net", "2mdn.net", "moatads.com", "mathtag.com",
    "everesttech.net", "rlcdn.com", "agkn.com", "bluekai.com", "krxd.net",
    "sharethis.com", "quantserve.com", "chartbeat.net", "branch.io",
    "onetrust.com", "cookielaw.org", "usercentrics.eu", "trustarc.com",
    "jsdelivr.net", "unpkg.com", "cdnjs.cloudflare.com", "bootstrapcdn.com",
    "gravatar.com", "w3.org", "schema.org", "xmlrpc.org", "purl.org",
    "wp.com", "wordpress.org", "gmpg.org", "sectigo.com", "digicert.com",
    "globalsign.com", "godaddy.net", "letsencrypt.org", "ocsp.pki.goog",
    "apple-dns.net", "aaplimg.com", "icloud-content.com", "mzstatic.com",
    "push.apple.com", "cdn-apple.com",
    "amazontrust.com", "media-amazon.com", "ssl-images-amazon.com",
    "amazon-adsystem.com", "images-amazon.com", "a2z.com", "peer39.net",
    "yandex.net", "yastatic.net", "vk.me", "userapi.com", "mycdn.me",
    "alicdn.com", "aliyuncs.com", "alipayobjects.com", "bdstatic.com",
    "baidustatic.com", "bcebos.com", "qhimg.com", "qhres2.com", "360.cn",
    "gtimg.com", "qpic.cn", "qq.com.cn", "myqcloud.com", "tencent-cloud.net",
    "sinaimg.cn", "weibocdn.com", "bytedance.map.fastly.net", "byteoversea.com",
    "ibytedtos.com", "bytecdn.cn", "pstatp.com", "snssdk.com", "zijieapi.com",
    "licdn.com", "twimg.com", "t.co", "redditstatic.com", "redditmedia.com",
    "redd.it", "imgix.net", "cloudinary.com", "imgur.io", "shopifycdn.com",
    "shopifysvc.com", "myshopify.com", "squarespace-cdn.com", "wixstatic.com",
    "parastorage.com", "typekit.net", "fontawesome.com", "fonts.net",
    "roblox.rbxcdn.com", "rbxcdn.com", "epicgames.dev", "unity3d.com",
    "unityads.unity3d.com", "steamstatic.com", "steamcontent.com",
    "nflxvideo.net", "nflximg.net", "nflxso.net", "nflxext.com",
    "ttvnw.net", "jtvnw.net", "spotifycdn.com", "scdn.co", "audioscrobbler.com",
    "zoom.com.cn", "zoomgov.com", "webex.com.cn", "ringcentral.biz",
    "trbcdn.net", "cdnvideo.ru", "megogo.net", "vidmate.mobi",
    "linksynergy.com", "dpbolvw.net", "anrdoezrs.net", "jdoqocy.com",
    "kqzyfj.com", "tkqlhce.com", "awin1.com", "prf.hn", "shareasale.com",
    "go2cloud.org", "trackingsystem.net", "clickbank.net",
    "sendgrid.net", "mailgun.org", "mandrillapp.com", "mcsv.net", "list-manage.com",
    "constantcontact.com", "sparkpostmail.com", "amazonses.com",
    "hubspot.net", "hs-scripts.com", "hsforms.net", "pardot.com",
    "salesforceliveagent.com", "force.com", "my.salesforce.com",
    "arpa", "local", "localhost", "example.com", "test.com", "invalid",
}
INFRA_SUFFIX = (
    ".awsdns-00.org", ".awsdns-01.net", "-dns.com", ".arpa",
    "cdn.net", "cdn.com", "-cdn.net", "-cdn.com",
)
INFRA_SUBSTR = (
    "awsdns", "ns1.", "ns2.", "dnsimple", "cloudns", "hostedemail",
    "telemetry", "crashlog", "adservice", "adserver", "pixel.",
)


def is_infra(d):
    if d in INFRA_EXACT:
        return True
    if any(d.endswith(s) for s in INFRA_SUFFIX):
        return True
    if any(s in d for s in INFRA_SUBSTR):
        return True
    return False


# --------------------------------------------------------------- TOS signals
# Href path fragments, strongest first.
HREF_PAT = [
    (r"/terms[-_]?(of[-_]?)?(service|use|and[-_]?conditions)", 100),
    (r"/(legal/)?terms[-_]?of[-_]?(service|use)", 100),
    (r"/user[-_]?agreement", 95),
    (r"/conditions[-_]?of[-_]?use", 95),
    (r"/terms[-_]?(and|&)[-_]?conditions", 95),
    (r"/nutzungsbedingungen", 92),
    (r"/conditions[-_]?(generales|d.utilisation)", 92),
    (r"/terminos(-|_)?(y|de)?(-|_)?(condiciones|uso|servicio)", 92),
    (r"/termos[-_]?(de[-_]?)?(uso|servico|servi.o)", 92),
    (r"/(condizioni|termini)[-_]?(di[-_]?)?(uso|servizio)", 92),
    (r"/(kullanim[-_]?)?(sartlar|kosullar)", 90),
    (r"/(polzovatelskoe[-_]?)?soglashenie", 90),
    (r"/(usloviya|pravila)", 80),
    (r"/(riyou|kiyaku|riyoukiyaku)", 90),
    (r"/(fuwu|xieyi|tiaokuan)", 88),
    (r"/legal/tos\b", 95),
    (r"/tos(\.|/|$|\?|#)", 88),
    (r"/(legal|policies|policy|about|help|support|info)/.*term", 85),
    (r"/eula", 70),
    (r"/terms", 82),
    (r"/(legal|policies)(/|$)", 40),
    (r"/conditions", 55),
    (r"/agreement", 55),
    (r"/reglement", 50),
]
# Anchor-text signals.
TEXT_PAT = [
    (r"^\s*terms\s*(of\s*(service|use)|and\s*conditions|&\s*conditions)?\s*$", 100),
    (r"terms\s+of\s+(service|use)", 100),
    (r"terms\s+(and|&)\s+conditions", 98),
    (r"conditions\s+of\s+use", 95),
    (r"user\s+agreement", 95),
    (r"terms\b", 80),
    (r"nutzungsbedingungen|allgemeine\s+gesch.ftsbedingungen|\bagb\b", 95),
    (r"conditions\s+(g.n.rales|d.utilisation)", 95),
    (r"t.rminos\s+(y\s+condiciones|de\s+(uso|servicio))", 95),
    (r"termos\s+de\s+(uso|servi.o)", 95),
    (r"(termini|condizioni)\s+(e\s+condizioni|di\s+(uso|servizio|utilizzo))", 95),
    (r"algemene\s+voorwaarden|gebruiksvoorwaarden", 95),
    (r"kullan.m\s+(ko.ullar|.artlar)", 95),
    (r"warunki\s+(korzystania|.wiadczenia)|regulamin", 95),
    (r"villk.r|anv.ndarvillkor|brugsbetingelser|k.ytt.ehdot", 93),
    (r"пользовательское\s+соглашение|условия\s+использования|условия", 95),
    (r"умови\s+використання", 93),
    (r"利用規約|ご利用規約|利用条件", 98),
    (r"服务条款|服務條款|使用条款|使用條款|用户协议|用戶協議", 98),
    (r"이용약관|서비스\s*약관", 98),
    (r"(الشروط|شروط\s+الاستخدام|شروط\s+الخدمة|اتفاقية\s+الاستخدام)", 95),
    (r"(תנאי\s+שימוש)", 95),
    (r"(เงื่อนไขการใช้)", 95),
    (r"(điều\s+khoản)", 95),
    (r"(syarat|ketentuan)", 90),
    (r"(शर्तें|उपयोग\s+की\s+शर्तें)", 92),
    (r"^\s*(legal|legal\s+notice|impressum|legal\s+information)\s*$", 35),
]
HREF_RX = [(re.compile(p, re.I), s) for p, s in HREF_PAT]
TEXT_RX = [(re.compile(p, re.I | re.U), s) for p, s in TEXT_PAT]

NEG_RX = re.compile(
    r"privacy|cookie|gdpr|ccpa|dsa|dmca|copyright|trademark|patent|"
    r"accessibility|imprint|impressum|disclaimer|refund|return|shipping|"
    r"cancellation|sitemap|careers|jobs|press|investor|advertis|affiliate|"
    r"community[-_]?guidelines|guidelines|safety|security|modern[-_]?slavery|"
    r"anti[-_]?spam|acceptable[-_]?use|sla\b|dpa\b|sub[-_]?processor|"
    r"supplier|vendor|procurement|tax|billing[-_]?terms|promo|sweepstake|"
    r"contest|coupon|giftcard", re.I)

# Fallback probe paths.
PROBE = [
    "/terms", "/terms-of-service", "/terms-of-use", "/tos",
    "/legal/terms", "/terms.html", "/terms.php", "/terms-and-conditions",
    "/legal", "/policies/terms", "/en/terms", "/user-agreement",
]

# Sites whose homepage is a login wall, an SPA shell, or a bot challenge, so no
# footer link exists to crawl. Seeds are tried first but must still pass the
# same HTTP verification as any crawled URL; failures fall through to crawling.
SEEDS = {
    "amazon.com": "https://www.amazon.com/gp/help/customer/display.html?nodeId=508088",
    "amazon.co.uk": "https://www.amazon.co.uk/gp/help/customer/display.html?nodeId=1040616",
    "amazon.de": "https://www.amazon.de/gp/help/customer/display.html?nodeId=505048",
    "amazon.co.jp": "https://www.amazon.co.jp/gp/help/customer/display.html?nodeId=643004",
    "amazon.in": "https://www.amazon.in/gp/help/customer/display.html?nodeId=200545940",
    "live.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "outlook.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "msn.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "microsoftonline.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "sharepoint.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "skype.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "xbox.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "bing.com": "https://www.microsoft.com/en-us/servicesagreement/",
    "dzen.ru": "https://yandex.ru/legal/zen_termsofuse/",
    "yandex.ru": "https://yandex.ru/legal/rules/",
    "vk.com": "https://vk.com/terms",
    "ok.ru": "https://ok.ru/regulations",
    "roblox.com": "https://en.help.roblox.com/hc/en-us/articles/115004647846-Roblox-Terms-of-Use",
    "whatsapp.com": "https://www.whatsapp.com/legal/terms-of-service",
    "messenger.com": "https://www.facebook.com/legal/terms",
    "threads.com": "https://help.instagram.com/769983657850450/",
    "tiktok.com": "https://www.tiktok.com/legal/page/row/terms-of-service/en",
    "douyin.com": "https://www.douyin.com/agreements/user",
    "snapchat.com": "https://snap.com/en-US/terms",
    "discord.com": "https://discord.com/terms",
    "telegram.org": "https://telegram.org/tos",
    "t.me": "https://telegram.org/tos",
    "pinterest.com": "https://policy.pinterest.com/en/terms-of-service",
    "spotify.com": "https://www.spotify.com/us/legal/end-user-agreement/",
    "twitch.tv": "https://www.twitch.tv/p/en/legal/terms-of-service/",
    "paypal.com": "https://www.paypal.com/us/legalhub/useragreement-full",
    "ebay.com": "https://www.ebay.com/help/policies/member-behaviour-policies/user-agreement?id=4259",
    "netflix.com": "https://help.netflix.com/legal/termsofuse",
    "zoom.us": "https://explore.zoom.us/en/terms/",
    "zoom.com": "https://explore.zoom.us/en/terms/",
    "canva.com": "https://www.canva.com/policies/terms-of-use/",
    "chatgpt.com": "https://openai.com/policies/row-terms-of-use/",
    "openai.com": "https://openai.com/policies/row-terms-of-use/",
    "claude.ai": "https://www.anthropic.com/legal/consumer-terms",
    "anthropic.com": "https://www.anthropic.com/legal/consumer-terms",
    "steampowered.com": "https://store.steampowered.com/subscriber_agreement/",
    "steamcommunity.com": "https://store.steampowered.com/subscriber_agreement/",
    "epicgames.com": "https://www.epicgames.com/site/en-US/tos",
    "adobe.com": "https://www.adobe.com/legal/terms.html",
    "dropbox.com": "https://www.dropbox.com/terms",
    "wetransfer.com": "https://wetransfer.com/legal/terms",
    "booking.com": "https://www.booking.com/content/terms.html",
    "airbnb.com": "https://www.airbnb.com/help/article/2908",
    "aliexpress.com": "https://terms.alicdn.com/legal-agreement/terms/suit_bu1_aliexpress/suit_bu1_aliexpress201703241209_37835.html",
    "alibaba.com": "https://rule.alibaba.com/rule/detail/2041.htm",
    "taobao.com": "https://terms.alicdn.com/legal-agreement/terms/suit_bu1_taobao/suit_bu1_taobao201703241622_61002.html",
    "baidu.com": "https://passport.baidu.com/static/passpc-account/html/protocal.html",
    "qq.com": "https://www.qq.com/contract.shtml",
    "weibo.com": "https://weibo.com/signup/v5/protocol",
    "bilibili.com": "https://www.bilibili.com/protocal/licence.html",
    "naver.com": "https://policy.naver.com/policy/service.html",
    "rakuten.co.jp": "https://privacy.rakuten.co.jp/terms/",
    "yahoo.co.jp": "https://about.yahoo.co.jp/common/terms/",
    "wikipedia.org": "https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use",
    "wikimedia.org": "https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use",
    "github.com": "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service",
    "gitlab.com": "https://handbook.gitlab.com/handbook/legal/saas-subscription-agreement/",
    "stackoverflow.com": "https://stackoverflow.com/legal/terms-of-service/public",
    "reddit.com": "https://redditinc.com/policies/user-agreement",
    "quora.com": "https://www.quora.com/about/tos",
    "medium.com": "https://policy.medium.com/medium-terms-of-service-9db0094a1e0f",
    "imdb.com": "https://www.imdb.com/conditions",
    "walmart.com": "https://www.walmart.com/help/article/walmart-com-terms-of-use/3b75080af40340d6bbd596f116fae5a0",
    "target.com": "https://www.target.com/c/terms-conditions/-/N-4sr7p",
    "instagram.com": "https://help.instagram.com/581066165581870/",
    "facebook.com": "https://www.facebook.com/legal/terms",
    "linkedin.com": "https://www.linkedin.com/legal/user-agreement",
    "x.com": "https://x.com/en/tos",
    "twitter.com": "https://x.com/en/tos",
    "apple.com": "https://www.apple.com/legal/internet-services/terms/site.html",
    "icloud.com": "https://www.apple.com/legal/internet-services/icloud/",
    "google.com": "https://policies.google.com/terms",
    "youtube.com": "https://www.youtube.com/t/terms",
    "gmail.com": "https://policies.google.com/terms",
    "blogger.com": "https://www.blogger.com/go/terms",
    "shopify.com": "https://www.shopify.com/legal/terms",
    "wordpress.com": "https://wordpress.com/tos/",
    "cloudflare.com": "https://www.cloudflare.com/website-terms/",
    "salesforce.com": "https://www.salesforce.com/company/legal/agreements/",
    "oracle.com": "https://www.oracle.com/legal/terms.html",
    "ibm.com": "https://www.ibm.com/legal",
    "intuit.com": "https://www.intuit.com/legal/terms/",
    "coinbase.com": "https://www.coinbase.com/legal/user_agreement/united_states",
    "binance.com": "https://www.binance.com/en/terms",
    "wise.com": "https://wise.com/gb/legal/",
    "revolut.com": "https://www.revolut.com/legal/terms/",
    "temu.com": "https://www.temu.com/terms-of-use.html",
    "shein.com": "https://us.shein.com/Terms-and-Conditions-a-399.html",
    "etsy.com": "https://www.etsy.com/legal/terms-of-use/",
    "duolingo.com": "https://www.duolingo.com/terms",
    "coursera.org": "https://www.coursera.org/about/terms",
    "udemy.com": "https://www.udemy.com/terms/",
    "khanacademy.org": "https://www.khanacademy.org/about/tos",
    "grammarly.com": "https://www.grammarly.com/terms",
    "notion.com": "https://www.notion.com/terms",
    "slack.com": "https://slack.com/terms-of-service",
    "atlassian.com": "https://www.atlassian.com/legal/cloud-terms-of-service",
    "figma.com": "https://www.figma.com/legal/tos/",
    "trello.com": "https://www.atlassian.com/legal/cloud-terms-of-service",
    "uber.com": "https://www.uber.com/legal/en/document/?name=general-terms-of-use",
    "doordash.com": "https://help.doordash.com/legal/document?type=cx-terms-and-conditions",
    "expedia.com": "https://www.expedia.com/lp/lp/terms-of-use",
    "tripadvisor.com": "https://tripadvisor.mediaroom.com/us-terms-of-use",
    "nytimes.com": "https://help.nytimes.com/hc/en-us/articles/115014893428-Terms-of-Service",
    "bbc.com": "https://www.bbc.co.uk/usingthebbc/terms/",
    "bbc.co.uk": "https://www.bbc.co.uk/usingthebbc/terms/",
    "cnn.com": "https://edition.cnn.com/terms-of-use",
    "espn.com": "https://disneytermsofuse.com/english/",
    "disneyplus.com": "https://disneytermsofuse.com/english/",
    "hulu.com": "https://www.hulu.com/terms",
    "max.com": "https://www.max.com/terms-of-use",
    "primevideo.com": "https://www.primevideo.com/help?nodeId=202095490",
    "soundcloud.com": "https://soundcloud.com/terms-of-use",
    "vimeo.com": "https://vimeo.com/terms",
    "dailymotion.com": "https://legal.dailymotion.com/en/terms-of-use/",
    "fandom.com": "https://www.fandom.com/terms-of-use",
    "archive.org": "https://archive.org/about/terms",
    "wix.com": "https://www.wix.com/about/terms-of-use",
    "squarespace.com": "https://www.squarespace.com/terms-of-service",
    "godaddy.com": "https://www.godaddy.com/legal/agreements/universal-terms-of-service-agreement",
    "namecheap.com": "https://www.namecheap.com/legal/universal/universal-tos/",
    "hostinger.com": "https://www.hostinger.com/terms",
    "digitalocean.com": "https://www.digitalocean.com/legal/terms-of-service-agreement",
    "vercel.com": "https://vercel.com/legal/terms",
    "netlify.com": "https://www.netlify.com/legal/terms-of-use/",
    "heroku.com": "https://www.salesforce.com/company/legal/agreements/",
    "npmjs.com": "https://docs.npmjs.com/policies/terms",
    "pypi.org": "https://pypi.org/policy/terms-of-use/",
    "docker.com": "https://www.docker.com/legal/docker-terms-service/",
    "mozilla.org": "https://www.mozilla.org/en-US/about/legal/terms/mozilla/",
    "opera.com": "https://legal.opera.com/terms/",
    "brave.com": "https://brave.com/terms-of-use/",
    "duckduckgo.com": "https://duckduckgo.com/terms",
    "nvidia.com": "https://www.nvidia.com/en-us/about-nvidia/terms-of-service/",
    "samsung.com": "https://www.samsung.com/us/common/legal.html",
    "xiaomi.com": "https://www.mi.com/global/about/policy/",
    "huawei.com": "https://consumer.huawei.com/en/legal/terms-of-use/",
    "lenovo.com": "https://www.lenovo.com/us/en/legal/termsofuse/",
    "dell.com": "https://www.dell.com/learn/us/en/uscorp1/terms-of-sale",
    "hp.com": "https://www.hp.com/us-en/terms-of-use.html",
    "intel.com": "https://www.intel.com/content/www/us/en/legal/terms-of-use.html",
    "amd.com": "https://www.amd.com/en/corporate/copyright",
    "tesla.com": "https://www.tesla.com/legal/terms-conditions",
}


# Body text that confirms a page really is a terms document.
BODY_OK = re.compile(
    r"terms\s+of\s+(service|use)|terms\s+and\s+conditions|user\s+agreement|"
    r"conditions\s+of\s+use|these\s+terms|the\s+terms|by\s+(using|accessing)|"
    r"agreement\s+between|nutzungsbedingungen|gesch.ftsbedingungen|"
    r"conditions\s+g.n.rales|conditions\s+d.utilisation|"
    r"t.rminos|termos|condizioni|termini|voorwaarden|ko.ullar|.artlar|"
    r"warunki|regulamin|villk.r|betingelser|k.ytt.ehdot|podm.nky|"
    r"felhaszn.l.si|termeni|.....|соглашение|условия|використання|"
    r"利用規約|利用条件|服务条款|服務條款|使用条款|用户协议|用戶協議|이용약관|"
    r"شروط|الشروط|اتفاقية|תנאי|เงื่อนไข|điều\s*khoản|ketentuan|syarat|शर्त",
    re.I | re.U)

# A title that names the document. Must be a phrase: a headline about a "jail
# terms scandal" contains the word "terms" but is not a contract.
TERMS_TITLE = re.compile(
    r"terms\s*(and|&|\+)?\s*(of\s+)?(service|use|sale|business|"
    r"conditions|agreement)|"
    r"(general|standard|website|site|user|legal|service)\s+terms|"
    r"terms\s*(&|and)\s*conditions|(^|\W)(terms|tos)(\W*$|\s*[|\-–—:])|"
    r"user\s+agreement|(services?|subscriber|licen[cs]e|hosting|customer)\s+"
    r"agreement|end\s+user\s+licen|eula|conditions\s+of\s+(use|sale)|"
    r"legal\s+(notice|terms|information|agreement)|impressum|"
    r"nutzungsbedingungen|gesch.ftsbedingungen|(^|\W)agb(\W|$)|"
    r"conditions\s+g.n.rales|conditions\s+d.utilisation|mentions\s+l.gales|"
    r"t.rminos\s+(y|de)|condiciones\s+(de|generales)|"
    r"termos\s+(de|e)|condi..es\s+(de|gerais)|"
    r"condizioni\s+(di|generali)|termini\s+(e|di)|"
    r"algemene\s+voorwaarden|(gebruiks)?voorwaarden|"
    r"kullan.m\s+ko.ullar|hizmet\s+ko.ullar|kullan.c.\s+s.zle.mesi|"
    r"warunki\s+(korzystania|.wiadczenia|umowy)|regulamin|"
    r"(anv.ndar|allm.nna|k.p|medlems|abonnement|leverans)villkor|"
    r"villkor\s*(f.r|och)|bruksvilk.r|betingelser|k.ytt.ehdot|"
    r"podm.nky\s+(pou..v|slu.eb)|podmienky|"
    r"felhaszn.l.si\s+felt.telek|termeni\s+.i\s+condi|"
    r"uslovi\s+kori..enja|pravila\s+kori..enja|"
    r"условия\s+(использования|предоставления|пользования)|"
    r"пользовательское\s+соглашение|"
    r"користування|умови\s+використання|"
    r"利用規約|利用条件|会員規約|サービス規約|"
    r"服务条款|服務條款|使用条款|使用條款|用户协议|用戶協議|服务协议|服務協議|"
    r"使用者條款|條款及細則|"
    r"이용약관|서비스\s*약관|"
    r"شروط\s*(الاستخدام|الخدمة)|الشروط\s*والأحكام|اتفاقية\s*الاستخدام|"
    r"תנאי\s*(שימוש|השימוש)|תקנון|"
    r"เงื่อนไข|ข้อกำหนด|"
    r"điều\s*kho.n|thỏa\s*thu.n\s*(ng.|s.)|"
    r"(syarat|ketentuan|persyaratan)\s*(dan|&|layanan|penggunaan)|"
    r"(शर्त|नियम\s*और\s*शर्त)",
    re.I | re.U)

# Paths that are never a terms document, however terms-like the body looks.
JUNK_PATH = re.compile(
    r"(^|/)(404|40[0-9]\.html?|error|errors|not[-_]?found|notfound|"
    r"page[-_]?not[-_]?found|noaccess|denied|blocked|captcha|"
    r"vpn[-_]?(block|blocked|detect|detected)|"
    r"login|signin|sign[-_]?in|signup|sign[-_]?up|register|auth|oauth|"
    r"logout|cart|checkout|sitemap|rss|feed)([-_./]|$)", re.I)

# Junk only when the path carries no terms wording of its own -- plenty of
# sites really do publish "partner terms" or "promotion terms".
SOFT_JUNK = re.compile(
    r"(^|/)(referral|partners?|affiliate|promo|campaign|subscribe|"
    r"newsletter|search|index|home)([-_./]|$)", re.I)

# Any terms wording anywhere in the path, not just at a segment boundary.
PATH_HINT = re.compile(
    r"term|tos|tou|condition|agreement|legal|eula|polic|bedingung|agb|"
    r"utilisation|condicion|termo|termino|condizion|termini|voorwaard|"
    r"kosul|sartlar|sozlesme|warunk|regulamin|villkor|betingelse|vilkar|"
    r"ehdot|podm|felhaszn|termeni|uslovi|pravila|zasad|soglashenie|dogovor|"
    r"kiyaku|riyou|yakkan|xieyi|tiaokuan", re.I)


# Boilerplate that only appears in an actual contract. Counting distinct hits
# lets a real terms page through even when its title and path say nothing --
# help-centre article IDs, for instance -- while a news article that merely
# uses the word "terms" never accumulates two of these.
LEGAL_SIGNALS = [
    re.compile(r"reserve\s+the\s+right|sole\s+discretion|"
               r"vorbehalten|nous\s+r.servons|se\s+reserva|riserva", re.I),
    re.compile(r"governing\s+law|jurisdiction|applicable\s+law|"
               r"anwendbares\s+recht|loi\s+applicable|ley\s+aplicable|"
               r"applicable\s+jurisdiction|подсудност|применимое\s+право", re.I),
    re.compile(r"limitation\s+of\s+liability|disclaimer\s+of\s+warrant|"
               r"no\s+warrant|haftungsbeschr.nkung|responsabilit|"
               r"ответственност|garantie", re.I),
    re.compile(r"indemnif|hold\s+harmless|sch.dlos", re.I),
    re.compile(r"arbitration|class\s+action|dispute\s+resolution|"
               r"schiedsverfahren|streitbeilegung|разрешение\s+споров", re.I),
    re.compile(r"intellectual\s+property|copyright\s+(is|are|owner|notice)|"
               r"trademarks?\s+(are|of|and)|urheberrecht|"
               r"propri.t.\s+intellectuelle|интеллектуальн", re.I),
    re.compile(r"terminate\s+(your|the|this)|suspend\s+(your|the)\s+account|"
               r"k.ndigen|resiliation|прекратить", re.I),
    re.compile(r"these\s+terms|this\s+agreement|the\s+agreement\s+between|"
               r"by\s+(using|accessing|continuing)|"
               r"diese\s+bedingungen|ces\s+conditions|estos\s+t.rminos", re.I),
    re.compile(r"privacy\s+policy|datenschutzerkl.rung|"
               r"politique\s+de\s+confidentialit.|pol.tica\s+de\s+privacidad|"
               r"политика\s+конфиденциальности|プライバシー", re.I),
]


def legal_score(text):
    return sum(1 for rx in LEGAL_SIGNALS if rx.search(text))


ERROR_ANYWHERE = re.compile(r"404|error|forbidden|not.?found|no.?access", re.I)

# Wording a soft 404 uses while still answering 200.
SOFT_404 = re.compile(
    r"page\s+(you\s+\w+\s+)?(not\s+be\s+found|cannot\s+be\s+found|"
    r"could\s+not\s+be\s+found|does\s+not\s+exist|isn.t\s+available|"
    r"no\s+longer\s+available)|"
    r"(^|\W)(404|page\s+not\s+found|not\s+found)(\W|$)|"
    r"we\s+can.t\s+find|nothing\s+(here|to\s+see)|"
    r"seite\s+nicht\s+gefunden|page\s+introuvable|"
    r"p.gina\s+no\s+(encontrada|existe)|p.gina\s+n.o\s+encontrada|"
    r"страница\s+не\s+найдена|お探しのページ|页面不存在|페이지를\s*찾을\s*수\s*없",
    re.I | re.U)
LOCALE_ONLY = re.compile(r"^[a-z]{2}([-_][a-z]{2,4})?$", re.I)


def junk_path(path):
    bare = path.strip("/")
    if not bare or LOCALE_ONLY.match(bare):
        return True          # a homepage is never the terms document
    if JUNK_PATH.search(path) or ERROR_ANYWHERE.search(path):
        return True
    return bool(SOFT_JUNK.search(path)) and not PATH_HINT.search(path)


# A path that is essentially unambiguous on its own.
STRONG_PATH = re.compile(
    r"(^|/)(terms([-_]?(of[-_]?)?(service|use|and[-_]?conditions))?|tos|"
    r"terms\.php|terms\.html|terms_of_service|termsofuse|termsofservice|"
    r"user[-_]?agreement|conditions[-_]?of[-_]?use|nutzungsbedingungen|"
    r"terminos|termos|kullanim[-_]?kosullari|soglashenie)"
    r"([-_./]|$|\?)", re.I)

CHARSET_RX = re.compile(
    rb"""<meta[^>]+charset\s*=\s*["']?\s*([a-zA-Z0-9_\-]+)""", re.I)

# Locale / tracking params that only add noise to a canonical TOS URL.
DROP_PARAMS = {
    "hl", "fg", "trk", "lang", "setlang", "locale", "lr", "cc", "country",
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "gclid", "fbclid", "ref_src", "ref_url", "_ga", "mc_cid", "mc_eid",
    "src", "source", "from", "referrer", "campaign", "sessionid", "sid",
}

TITLE_RX = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)
HEAD_RX = re.compile(r"<h[123][^>]*>(.*?)</h[123]\s*>", re.I | re.S)
OGSITE_RX = re.compile(
    r"<meta[^>]+property=[\"']og:site_name[\"'][^>]+content=[\"'](.*?)[\"']", re.I)
OGSITE_RX2 = re.compile(
    r"<meta[^>]+content=[\"'](.*?)[\"'][^>]+property=[\"']og:site_name[\"']", re.I)
APPNAME_RX = re.compile(
    r"<meta[^>]+name=[\"']application-name[\"'][^>]+content=[\"'](.*?)[\"']", re.I)
A_RX = re.compile(r"<a\s([^>]*?)>(.*?)</a>", re.I | re.S)
HREF_ATTR_RX = re.compile(r"""href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))""", re.I)
TAG_RX = re.compile(r"<[^>]+>")
WS_RX = re.compile(r"\s+")


SCRIPT_RX = re.compile(
    r"<(script|style|noscript|template|svg|iframe)\b[^>]*>.*?</\1\s*>",
    re.I | re.S)
# Unclosed <script> at the end of a truncated download would otherwise leak
# the whole tail of the JavaScript into the body text.
OPEN_SCRIPT_RX = re.compile(r"<(script|style)\b[^>]*>.*$", re.I | re.S)


def strip_tags(s):
    s = SCRIPT_RX.sub(" ", s)
    s = OPEN_SCRIPT_RX.sub(" ", s)
    return WS_RX.sub(" ", html.unescape(TAG_RX.sub(" ", s))).strip()


def make_session():
    s = requests.Session()
    s.headers.update(HEADERS)
    a = HTTPAdapter(pool_connections=4, pool_maxsize=4, max_retries=0)
    s.mount("http://", a)
    s.mount("https://", a)
    return s


MAX_BYTES = 700_000

# getaddrinfo is a blocking OS call that no socket timeout can interrupt. Under
# heavy thread fan-out the Windows resolver queues and each lookup can take tens
# of seconds, which pins every worker. Bound concurrent lookups and memoise the
# answers: TOS links live on a handful of repeated hosts (help./policies./legal.).
DNS_SEM = threading.Semaphore(int(os.environ.get("DNS_CONCURRENCY", "8")))
DNS_CACHE = {}
DNS_LOCK = threading.Lock()


def host_resolves(host):
    if not host:
        return False
    host = host.split("@")[-1].split(":")[0].lower()
    with DNS_LOCK:
        if host in DNS_CACHE:
            return DNS_CACHE[host]
    with DNS_SEM:
        with DNS_LOCK:
            if host in DNS_CACHE:
                return DNS_CACHE[host]
        try:
            socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
            ok = True
        except Exception:
            ok = False
    with DNS_LOCK:
        DNS_CACHE[host] = ok
    return ok


def fetch(sess, url, timeout=12, hard=None):
    """GET url and return (status, final_url, html_text, content_type).

    Reads via iter_content: raw.read(N) blocks until N bytes arrive, which
    hangs forever on keep-alive connections that send a short body. The
    wall-clock deadline is also enforced inside the read loop, because every
    arriving chunk resets the socket read timeout -- a server that trickles
    bytes slowly would otherwise never time out.
    """
    r = None
    deadline = time.monotonic() + (hard if hard is not None else timeout + 8)
    if not host_resolves(up.urlsplit(url).netloc):
        return None, url, "", "DNSFail"
    try:
        r = sess.get(url, timeout=(5, timeout), allow_redirects=True,
                     verify=False, stream=True)
        ct = r.headers.get("content-type", "") or ""
        if ct and not re.search(r"html|xml|text|json", ct, re.I):
            return r.status_code, r.url, "", ct
        buf = bytearray()
        for chunk in r.iter_content(chunk_size=32768):
            if chunk:
                buf.extend(chunk)
                if len(buf) >= MAX_BYTES:
                    break
            if time.monotonic() > deadline:
                break
        raw = bytes(buf)
        enc = None
        m = re.search(r"charset=([\w\-]+)", ct, re.I)
        if m:
            enc = m.group(1)
        if not enc:
            m2 = CHARSET_RX.search(raw[:4000])
            if m2:
                enc = m2.group(1).decode("ascii", "ignore")
        try:
            text = raw.decode(enc or "utf-8", "replace")
        except (LookupError, TypeError):
            text = raw.decode("utf-8", "replace")
        return r.status_code, r.url, text, ct
    except Exception as e:
        return None, url, "", type(e).__name__
    finally:
        if r is not None:
            try:
                r.close()
            except Exception:
                pass


COUNTRY_TAIL = re.compile(
    r"[\s,|\-–—]*\b(t.rkiye|turkey|deutschland|germany|espa.a|spain|brasil|"
    r"brazil|france|italia|italy|nederland|netherlands|polska|poland|"
    r"portugal|m.xico|mexico|argentina|colombia|chile|per.|india|indonesia|"
    r"vi.t\s*nam|vietnam|philippines|malaysia|singapore|thailand|japan|"
    r"canada|australia|united\s+states|usa|us|uk|united\s+kingdom|россия|"
    r"украина|日本|中国|台灣|香港|한국|россии)\b\s*$", re.I | re.U)


def clean_name(v, domain):
    v = WS_RX.sub(" ", v).strip().strip(" -|–—·»:,")
    v = COUNTRY_TAIL.sub("", v).strip(" -|–—·»:,")
    # Drop generic taglines that survived splitting.
    if re.fullmatch(r"(home|homepage|welcome|official\s+site|error|"
                    r"index|untitled|loading\.*|just\s+a\s+moment\.*|"
                    r"access\s+denied|attention\s+required.*)", v, re.I):
        return ""
    return v


def pick_fragment(t, domain):
    """'Search - Microsoft Bing' -> 'Microsoft Bing'."""
    base = re.sub(r"[^a-z0-9]", "", domain.split(".")[0].lower())
    for sep in ("|", " - ", " – ", " — ", "::", " · ", " » ", ": "):
        if sep in t:
            parts = [p.strip() for p in t.split(sep) if p.strip()]
            if not parts:
                break
            named = [p for p in parts
                     if base and base in re.sub(r"[^a-z0-9]", "", p.lower())]
            if named:
                return min(named, key=len)
            if len(parts[0]) > 45:
                return min(parts, key=len)
            return parts[0]
    return t


def site_name(domain, doc):
    for rx in (OGSITE_RX, OGSITE_RX2, APPNAME_RX):
        m = rx.search(doc)
        if m:
            v = clean_name(pick_fragment(strip_tags(m.group(1)), domain), domain)
            if 1 < len(v) <= 45:
                return v
    m = TITLE_RX.search(doc)
    if m:
        t = clean_name(pick_fragment(strip_tags(m.group(1)), domain), domain)
        if 1 < len(t) <= 45:
            return t
    base = domain.split(".")[0]
    return base.capitalize()
    base = domain.split(".")[0]
    return base.capitalize()


def score_link(href, text, domain):
    low_href = href.lower()
    if low_href.startswith(("mailto:", "tel:", "javascript:", "#")):
        return -1
    path = up.urlsplit(low_href).path + "?" + (up.urlsplit(low_href).query or "")
    best = 0
    for rx, sc in HREF_RX:
        if rx.search(path):
            best = max(best, sc)
            break
    tbest = 0
    for rx, sc in TEXT_RX:
        if rx.search(text):
            tbest = max(tbest, sc)
            break
    score = max(best, tbest) + (25 if (best and tbest) else 0)
    if not score:
        return -1
    blob = path + " " + text.lower()
    if NEG_RX.search(blob):
        # A privacy/cookie link that merely mentions terms drops out; a combined
        # "Terms & Privacy" page is still weakly useful.
        if best >= 82 or tbest >= 95:
            score -= 45
        else:
            return -1
    host = up.urlsplit(low_href).netloc
    if host:
        h = host.split("@")[-1].split(":")[0]
        if h.endswith(domain) or domain in h:
            score += 10
        else:
            score -= 20          # off-domain legal hubs are allowed but ranked lower
    else:
        score += 10
    if len(path) > 120:
        score -= 10
    return score


def verify(sess, url, timeout=10):
    """Return (tier, final_url, status).

    tier 'A' = 200 and the page identifies itself as a terms document
    tier 'B' = 200, unambiguous title or path, substantial body
    tier ''  = rejected
    """
    st, final, doc, ct = fetch(sess, url, timeout=timeout)
    if st != 200:
        return "", final, st
    if "html" not in (ct or "").lower() and "<html" not in doc[:2000].lower():
        return "", final, st
    fpath = up.urlsplit(final).path
    # A redirect to a 404, a login wall or the homepage means the candidate
    # was wrong, no matter how terms-like the resulting page reads.
    if junk_path(fpath) or junk_path(up.urlsplit(url).path):
        return "", final, st
    body = strip_tags(doc)
    head = TITLE_RX.search(doc)
    head = strip_tags(head.group(1)) if head else ""
    heads = " | ".join(strip_tags(h)[:120] for h in HEAD_RX.findall(doc)[:6])
    title_ok = bool(TERMS_TITLE.search(head) or TERMS_TITLE.search(heads))
    path_ok = bool(STRONG_PATH.search(fpath))
    soft404 = bool(SOFT_404.search(head + " " + heads + " " + body[:4000]))
    if len(body) < 350:
        # Client-rendered terms pages ship no readable text at all. An
        # unambiguous path answering 200 is still good evidence -- graded B so
        # it stays visible as "path confirmed, content not read".
        if path_ok and not soft404:
            return "B", final, st
        return "", final, st
    hay = head + " " + heads + " " + body[:250000]
    body_ok = bool(BODY_OK.search(hay))
    signals = legal_score(hay)
    # The document must name itself (title/heading/path) AND read like a
    # contract. Either alone is what let 404s and news articles through.
    if (title_ok or path_ok) and body_ok and signals >= 2:
        return "A", final, st
    if title_ok and path_ok and body_ok:
        return "A", final, st
    if signals >= 5 and body_ok:
        return "A", final, st
    if (title_ok or path_ok) and (body_ok or signals >= 2) and len(body) >= 1200:
        return "B", final, st
    if path_ok and not soft404:
        return "B", final, st
    return "", final, st


URL_IN_SERP = re.compile(r"https?://[^\s\"'<>\\)]+", re.I)


def registrable(host):
    parts = host.lower().split(".")
    return ".".join(parts[-2:]) if len(parts) >= 2 else host.lower()


def search_tos(sess, domain, left=None):
    """Ask search engines for the site's terms page. Returns scored URLs."""
    out, seen = [], set()
    queries = [
        ("https://html.duckduckgo.com/html/?q=",
         'site:%s "terms of service" OR "terms of use" OR "terms and conditions"'
         % domain),
        ("https://lite.duckduckgo.com/lite/?q=", "site:%s terms of service" % domain),
        ("https://www.bing.com/search?setlang=en&q=",
         "%s terms of service" % domain),
    ]
    for base, q in queries:
        if left is not None and left() < 12:
            break
        st, fin, doc, ct = fetch(sess, base + up.quote(q), timeout=10)
        if st != 200 or not doc:
            continue
        for raw in URL_IN_SERP.findall(doc):
            u = html.unescape(raw)
            # DuckDuckGo wraps results in /l/?uddg=<encoded>
            if "duckduckgo.com/l/" in u and "uddg=" in u:
                try:
                    u = up.unquote(re.search(r"uddg=([^&]+)", u).group(1))
                except Exception:
                    continue
            sp = up.urlsplit(u)
            if not sp.netloc:
                continue
            if registrable(sp.netloc) != registrable(domain):
                continue
            u = canon(u)
            if u in seen:
                continue
            seen.add(u)
            sc = score_link(u, "", domain)
            if sc > 0:
                out.append((sc, u))
        if out:
            break
    out.sort(key=lambda x: -x[0])
    return out[:6]


def canon(u):
    """Drop locale/tracking noise, keep the URL otherwise intact."""
    sp = up.urlsplit(u)
    q = [(k, v) for k, v in up.parse_qsl(sp.query, keep_blank_values=True)
         if k.lower() not in DROP_PARAMS and not k.lower().startswith("utm_")]
    path = sp.path or "/"
    if len(path) > 1 and path.endswith("/") and "." not in path.rsplit("/", 2)[-2:][0]:
        pass  # keep trailing slash: many sites 301 without it
    return up.urlunsplit((sp.scheme, sp.netloc, path, up.urlencode(q), ""))


BLOCKED_CODES = {400, 401, 403, 405, 406, 429, 451, 503, 520, 521, 522, 530}
DOMAIN_BUDGET = float(os.environ.get("DOMAIN_BUDGET", "32"))
USE_SEARCH = os.environ.get("USE_SEARCH", "0") == "1"


def process(rank, domain):
    rec = {"rank": rank, "domain": domain, "name": None, "site_url": None,
           "tos_url": None, "tier": None, "how": None, "note": None}
    t0 = time.monotonic()

    def left():
        return DOMAIN_BUDGET - (time.monotonic() - t0)

    sess = make_session()
    try:
        doc, st, final = "", None, None
        for cand_home in ("https://%s/" % domain, "https://www.%s/" % domain,
                          "http://%s/" % domain):
            st, final, doc, ct = fetch(sess, cand_home, timeout=12)
            if st and st < 400 and doc:
                break
            if left() < 12:
                break
        if st is None:
            rec["note"] = "unreachable"
            return rec
        rec["site_url"] = canon(final) if final else "https://" + domain
        if st >= 400:
            rec["note"] = "home_status:%s" % st
        rec["name"] = site_name(domain, doc or "")

        # ---- stage 0: verified seed for structurally uncrawlable sites
        if domain in SEEDS:
            tier, fin, code = verify(sess, SEEDS[domain])
            if tier:
                rec.update(tos_url=canon(fin), tier=tier, how="seed")
                return rec

        # ---- stage 1: links in the homepage HTML
        cands, seen = [], set()
        for m in A_RX.finditer(doc or ""):
            attrs, inner = m.group(1), m.group(2)
            hm = HREF_ATTR_RX.search(attrs)
            if not hm:
                continue
            href = html.unescape(
                hm.group(2) or hm.group(3) or hm.group(4) or "").strip()
            if not href:
                continue
            text = strip_tags(inner)
            if not text:
                am = re.search(r"aria-label\s*=\s*[\"']([^\"']+)", attrs, re.I)
                text = html.unescape(am.group(1)) if am else ""
            sc = score_link(href, text, domain)
            if sc <= 0:
                continue
            absu = up.urljoin(rec["site_url"], href)
            if not absu.lower().startswith(("http://", "https://")):
                continue
            absu = canon(absu)
            if absu in seen:
                continue
            seen.add(absu)
            cands.append((sc, absu, text))
        cands.sort(key=lambda x: -x[0])

        blocked = []
        for sc, url, text in cands[:6]:
            if left() < 8:
                break
            tier, fin, code = verify(sess, url, timeout=8)
            if tier:
                rec.update(tos_url=canon(fin), tier=tier,
                           how="link:%d:%s" % (sc, text[:32]))
                return rec
            if (code in BLOCKED_CODES
                    and STRONG_PATH.search(up.urlsplit(url).path)
                    and not junk_path(up.urlsplit(url).path)):
                blocked.append((sc, url, code, "link"))

        # ---- stage 2: probe conventional paths
        sp = up.urlsplit(rec["site_url"])
        root = "%s://%s" % (sp.scheme or "https", sp.netloc or domain)
        home_blocked = st >= 400
        for pi, p in enumerate(PROBE):
            if left() < 8:
                break
            tier, fin, code = verify(sess, root + p, timeout=6)
            if tier:
                rec.update(tos_url=canon(fin), tier=tier, how="probe:" + p)
                return rec
            # A 403 on /terms only means something when the whole site is
            # blocking us; otherwise it is just a path that does not exist.
            if home_blocked and pi < 4 and code in BLOCKED_CODES:
                blocked.append((60 - pi, root + p, code, "probe"))

        # ---- stage 3: ask search engines (off by default: at crawl scale the
        # engines rate-limit by tarpitting, which pins threads on established
        # connections that never send a byte, and it adds few new hits)
        if USE_SEARCH and left() > 14:
            for sc, url in search_tos(sess, domain, left):
                if left() < 8:
                    break
                tier, fin, code = verify(sess, url, timeout=8)
                if tier:
                    rec.update(tos_url=canon(fin), tier=tier, how="search:%d" % sc)
                    return rec
                if code in BLOCKED_CODES and STRONG_PATH.search(
                        up.urlsplit(url).path):
                    blocked.append((sc, url, code, "search"))

        # ---- tier C: site is bot-blocked, but it declared this link itself
        if blocked:
            blocked.sort(key=lambda x: -x[0])
            sc, url, code, src = blocked[0]
            rec.update(tos_url=url, tier="C",
                       how="%s_blocked:%s" % (src, code))
            return rec

        rec["note"] = (rec["note"] or "") + "|no_tos_found"
        return rec
    finally:
        sess.close()


def _watchdog():
    """Diagnostic: dump every thread stack so blocked calls are identifiable."""
    import faulthandler
    secs = float(os.environ["DUMP_AFTER"])
    time.sleep(secs)
    with open(os.path.join(HERE, "stacks.txt"), "w") as fh:
        faulthandler.dump_traceback(file=fh)


def main():
    if os.environ.get("DUMP_AFTER"):
        threading.Thread(target=_watchdog, daemon=True).start()

    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 6000
    workers = int(sys.argv[2]) if len(sys.argv) > 2 else 28
    out_path = os.environ.get("OUT_FILE", OUT)
    start = int(os.environ.get("START", "0"))
    end = int(os.environ.get("END", "10000000"))

    rows = []
    with open(IN_CSV, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or "," not in line:
                continue
            r, d = line.split(",", 1)
            d = d.strip().lower()
            if not r.isdigit() or is_infra(d) or "." not in d:
                continue
            rows.append((int(r), d))
            if len(rows) >= limit:
                break
    rows = rows[start:end]

    # Skip anything any shard already finished. A re-crawl of rows that were
    # rejected in QC passes RESUME_PREFIX so only its own output counts.
    resume_prefix = os.environ.get("RESUME_PREFIX", "results")
    done = set()
    for fn in os.listdir(HERE):
        if fn.startswith(resume_prefix) and fn.endswith(".jsonl"):
            with open(os.path.join(HERE, fn), encoding="utf-8") as f:
                for line in f:
                    try:
                        done.add(json.loads(line)["domain"])
                    except Exception:
                        pass
    todo = [(r, d) for r, d in rows if d not in done]
    print("slice=[%d:%d] candidates=%d already=%d todo=%d"
          % (start, end, len(rows), len(done), len(todo)), flush=True)

    lock = threading.Lock()
    n = [0, 0]
    # Wall-clock cap for the whole shard. Records are flushed one per line as
    # they finish, so an abandoned straggler costs one domain, never the run.
    run_budget = float(os.environ.get("RUN_BUDGET", "5400"))
    t_start = time.monotonic()
    with open(out_path, "a", encoding="utf-8") as out:
        with cf.ThreadPoolExecutor(max_workers=workers) as ex:
            futs = {ex.submit(process, r, d): d for r, d in todo}
            try:
                for fut in cf.as_completed(
                        futs, timeout=max(30.0, run_budget - (time.monotonic() - t_start))):
                    try:
                        rec = fut.result()
                    except Exception as e:
                        rec = {"domain": futs[fut], "tos_url": None,
                               "note": "crash:%s" % e}
                    with lock:
                        out.write(json.dumps(rec, ensure_ascii=False) + "\n")
                        out.flush()
                        n[0] += 1
                        if rec.get("tos_url"):
                            n[1] += 1
                        if n[0] % 50 == 0:
                            print("processed=%d found=%d elapsed=%ds"
                                  % (n[0], n[1], time.monotonic() - t_start),
                                  flush=True)
            except cf.TimeoutError:
                print("run budget exhausted, abandoning stragglers", flush=True)
    print("DONE processed=%d found=%d" % (n[0], n[1]), flush=True)
    sys.stdout.flush()
    os._exit(0)   # do not wait on any thread still blocked in a socket read


if __name__ == "__main__":
    main()
