"""墨龍（遊の幕開け → 墨龍の間）を試作 sho-proto からトップ（index.html）へ写す。

使い方：python build.py（一覧のページ list.html を作る）のあとに python sync_ryu.py。
- 写すのは sho-proto の index.html・css/・js/・img/・models/ だけ（check/・backup/・docs/ は写さない）。
- 試作の中の「一覧のページ」への絶対の URL を、このサイトの中の相対の道（list.html・docs/・apps/）に直す。
- 題・説明・OGP を本番用にし、月の画像の出典を連絡先の節に足す。
"""
import io
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "dev", "docs", "portfolio", "sho-proto"))
SITE = "https://taigatsuchihashi-create.github.io/portfolio/"

if not os.path.isfile(os.path.join(SRC, "index.html")):
    sys.exit("sho-proto が見つからない: " + SRC)

html = io.open(os.path.join(SRC, "index.html"), encoding="utf-8").read()


def must(old, new, count=1):
    global html
    n = html.count(old)
    if n != count:
        sys.exit("置き換え先の数が違う（%d 件、期待 %d）: %r" % (n, count, old[:80]))
    html = html.replace(old, new)


# 月の画像の出典（NASA SVS）を連絡先の節に足す
must('<p class="go"><a href="' + SITE + '#contact">一覧のページの連絡先を開く</a></p>',
     '<p class="go"><a href="' + SITE + '#contact">一覧のページの連絡先を開く</a></p>\n'
     '      <p class="more">月の画像：Moon: NASA\'s Scientific Visualization Studio</p>')

# 絶対の URL → サイトの中の相対の道
html = re.sub(re.escape(SITE) + r'(docs/|apps/)', r'\1', html)
html = re.sub('href="' + re.escape(SITE) + r'(#[^"]*)?"', lambda m: 'href="list.html' + (m.group(1) or '') + '"', html)
if SITE in html:
    sys.exit("絶対の URL が想定外に残った: %d" % html.count(SITE))

# 題・説明・OGP（一覧のページと同じ文言。canonical はトップ）
must("<title>遊 → 墨龍の間 — 槌橋泰雅（試作）</title>",
     "<title>槌橋泰雅 ポートフォリオ</title>\n"
     '<meta name="description" content="槌橋泰雅のポートフォリオ。ゲームの企画書、個人開発したツール、ゲーム分析レポート。">\n'
     '<link rel="canonical" href="' + SITE + '">\n'
     '<meta property="og:type" content="website">\n'
     '<meta property="og:locale" content="ja_JP">\n'
     '<meta property="og:title" content="槌橋泰雅 ポートフォリオ">\n'
     '<meta property="og:description" content="槌橋泰雅のポートフォリオ。ゲームの企画書、個人開発したツール、ゲーム分析レポート。">\n'
     '<meta property="og:url" content="' + SITE + '">\n'
     '<meta name="twitter:card" content="summary">')

# 前のトップの節へのリンク（/#works・/#t-brawl など）は一覧のページへ送る
must("<script>\n  document.documentElement.classList.add('js');",
     "<script>\n  if (/^#(top|about|works|tools|analysis|approach|contact|t-[a-z0-9-]+)$/.test(location.hash)) location.replace('list.html' + location.hash);\n"
     "  document.documentElement.classList.add('js');")

# 出典の行の字（月・像・：・'）を明朝の字の組に足す
must('%EF%BC%8F" media="print"', '%EF%BC%8F%E6%9C%88%E5%83%8F%EF%BC%9A%27" media="print"')

io.open(os.path.join(HERE, "index.html"), "w", encoding="utf-8", newline="\n").write(html)

for d in ("css", "js", "img", "models"):
    dst = os.path.join(HERE, d)
    if os.path.isdir(dst):
        shutil.rmtree(dst)
    shutil.copytree(os.path.join(SRC, d), dst)

# 節を閉じたときの題も本番用に
mp = os.path.join(HERE, "js", "main.js")
js = io.open(mp, encoding="utf-8", newline="").read()
old = "document.title = '墨龍の間 — 槌橋泰雅（試作）';"
if js.count(old) != 1:
    sys.exit("main.js の題の置き換え先が見つからない")
io.open(mp, "w", encoding="utf-8", newline="").write(js.replace(old, "document.title = '槌橋泰雅 ポートフォリオ';"))

print("ok: index.html ＋ css/ js/ img/ models/ を sho-proto から写した")
