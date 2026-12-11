# -*- coding: utf-8 -*-
"""portfolio-site/list.html（一覧のページ）を生成する。トップの index.html は sync_ryu.py が墨龍を写す。画像は assets/img/*.webp（遅れて読む）、CSS・JS・字の形は assets/ から差し込む。"""
import io, json, os

HTML = r"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="槌橋泰雅のポートフォリオ。ゲームの企画書、個人開発したツール、ゲーム分析レポート。">
<title>槌橋泰雅 ポートフォリオ</title>
<link rel="canonical" href="https://taigatsuchihashi-create.github.io/portfolio/list.html">
<meta property="og:type" content="website">
<meta property="og:locale" content="ja_JP">
<meta property="og:title" content="槌橋泰雅 ポートフォリオ">
<meta property="og:description" content="槌橋泰雅のポートフォリオ。ゲームの企画書、個人開発したツール、ゲーム分析レポート。">
<meta property="og:url" content="https://taigatsuchihashi-create.github.io/portfolio/list.html">
<meta name="twitter:card" content="summary">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Zen+Old+Mincho:wght@700;900&display=swap">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Old+Mincho:wght@700;900&display=swap" media="print" onload="this.media='all'">
<!-- 本文の字（Noto Sans JP）はパソコン・タブレットだけ読む。スマホは端末の字（Android＝Noto Sans CJK、iPhone＝ヒラギノ）で、読み込み後の組み直しを省く -->
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" media="print" onload="this.media='(min-width: 768px)'">
<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Old+Mincho:wght@700;900&display=swap"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" media="(min-width: 768px)"></noscript>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='3' width='26' height='26' rx='3' fill='%23B3271E' transform='rotate(-4 16 16)'/%3E%3Ctext x='16' y='23' font-size='18' text-anchor='middle' fill='%23FBF3EC' font-family='serif'%3E%E9%81%8A%3C/text%3E%3C/svg%3E">
<script>document.documentElement.classList.add("js");setTimeout(function(){if(!window.__appReady)document.documentElement.classList.remove("js")},4500)</script>
<style>
__STYLE__
</style>
</head>
<body>
<a class="skip" href="#main">本文へ移動</a>

<header class="hd">
  <div class="hd-in">
    <a class="brand" href="#top"><span class="seal" aria-hidden="true">槌</span>槌橋 泰雅</a>
    <nav class="nav" aria-label="ページ内の目次">
      <a href="#about">自己紹介</a>
      <a href="#works">企画書</a>
      <a href="#tools">開発</a>
      <a href="#analysis">分析</a>
      <a href="#approach">進め方</a>
      <a href="#contact">連絡先</a>
    </nav>
  </div>
  <i class="prog" aria-hidden="true"></i>
</header>

<main id="main" tabindex="-1">
<section class="hero" id="top">
  <div class="hero-in">
    <button class="sho" type="button" aria-label="大字「遊」をもう一度書く">
      <canvas aria-hidden="true"></canvas>
      <svg aria-hidden="true" focusable="false"></svg>
      <span class="hanko" aria-hidden="true">泰雅</span>
      <span class="hint" aria-hidden="true">押すと、もう一度書く</span>
    </button>
    <h1 class="vt">面白さを分析して、<br>自分の手で形にする。</h1>
    <div class="hero-foot">
      <div>
        <p class="lede">遊んだゲームの面白さを分解して企画書に書き、気になったことは自分でツールを作って確かめてきました。ここには企画書2本、自分で作ったツール5本、ゲームの分析レポート1本を載せています。</p>
        <p class="who"><b>槌橋 泰雅</b>2028年卒　関西学院大学 国際学部 国際学科 3年　／　カウナス工科大学（リトアニア）交換留学　／　TOEIC L&amp;R 785・IELTS 5.5</p>
      </div>
      <a class="cue" href="#about" aria-label="自己紹介へ進む"><span class="cue-t">下へ</span><span class="cue-l" aria-hidden="true"><i></i></span></a>
    </div>
  </div>
</section>

<section class="band tint" id="about">
  <div class="in">
    <div class="sh">
      <div class="rule"></div>
      <h2>自己紹介</h2>
    </div>
    <div class="about">
      <div class="txt">
        <p class="lead">好きなゲームほど、どこが効いているのかを数字で確かめたくなります。</p>
        <p>対戦データを集めるツールを作ったのも、企画書の市場分析を公表された数字だけで書いたのも、そのためです。</p>
        <p>リトアニアに留学していたとき、現地の友人と日本語版の『桃太郎電鉄』を20年モードで遊びました。私が通訳しながら進めて、気づけば朝になっていました。言葉も文化も違う相手と、同じ画面で笑い合える。ゲームはそれを届けられるものだと、そのとき実感しました。</p>
        <p>遊ぶ人の行動をデータで確かめながら、国や言葉を越えて遊ばれるゲームを企画できる人になりたいと考えています。</p>
      </div>
      <ol class="tl">
        <li><time>2024年4月</time><span>関西学院大学 国際学部に入学。Unity と C# でゲームを作り始める</span></li>
        <li><time>2025年7〜9月</time><span>フィリピンで語学留学</span></li>
        <li><time>2026年1〜6月</time><span>カウナス工科大学（リトアニア）情報学部に交換留学。C#・Python・システムシミュレーションを英語で履修</span></li>
        <li><time>2026年6月</time><span>社外の企画書ワークショップに企画書を応募・提出</span></li>
        <li><time>2026年9月</time><span>選ばれて特別回に参加し、社員の方に企画書を直接見ていただく</span></li>
        <li><time>2026年10月</time><span>指摘をもとに、企画書を全面的に作り直す</span></li>
      </ol>
    </div>
  </div>
</section>

<section class="band" id="works">
  <div class="in">
    <div class="sh">
      <div class="rule"></div>
      <h2>企画書</h2>
      <p>どちらも全ページをPDFで公開しています。</p>
    </div>

    <article class="work">
      <div class="body">
        <h3>ふくらめ！ドカンボール</h3>
        <p class="role">要件企画書 / 小学3年生向け・3分で決着する架空のスポーツ</p>
        <p>玉を相手ゴールに運べば点になる、2対2の3分勝負です。「小学3年生」「架空のスポーツ」「3分で決着」という3つの要件を分解し、ルールを1行で言い切れるところまで削りました。小学3年生は、説明が長かったりルールが多かったりすると覚えられないので、読む前にやって分かることが必要だと考えたからです。だから、遊びの深さをルールの数ではなく、たった1つのジレンマから生まれる読み合いで作っています。</p>
        <p class="quote">玉は持っているほどふくらんで高得点になる。でも、ふくらむほど足が遅くなり、当てられると割れて相手の点になる。</p>
        <p>「当てられる」とは、追う側にタックルされることです。持つ側は「もう少しふくらませるか、今すぐゴールに向かうか」、追う側は「いつタックルしに行くか」。この読み合いが両方に同時に生まれます。核の1行ルールは変えずに、コートの仕掛けや玉の種類で遊びを広げる拡張案も、企画書に入れています。</p>
        <div class="links"><a class="lnk solid" href="docs/dokanball.pdf">企画書を読む（PDF・9ページ）</a></div>
      </div>
      <div class="media">
        <figure><img src="__dokan_cover__" alt="『ふくらめ！ドカンボール』企画書の表紙"><figcaption>表紙</figcaption></figure>
        <figure><img src="__dokan_rule__" alt="ターゲットと企画の核となるルールを示したページ"><figcaption>ターゲットと企画の核</figcaption></figure>
      </div>
    </article>

    <article class="work flip">
      <div class="media">
        <figure><img src="__real_cover__" alt="『リアルか、超次元か』企画書の表紙"><figcaption>表紙</figcaption></figure>
        <figure><img src="__real_hero__" alt="戦術の組み立てからシュートまでの流れを図示したページ"><figcaption>面白さの核となる一瞬</figcaption></figure>
        <figure><img src="__real_extra__" alt="ターゲットの母数を公表データで示したページ"><figcaption>ターゲットの母数</figcaption></figure>
      </div>
      <div class="body">
        <h3>リアルか、超次元か</h3>
        <p class="role">オリジナル企画書 / サッカーゲーム</p>
        <p>サッカーゲームは、リアルを追求するほど操作が難しくなって離れられ、派手にするほど競技性が薄れます。その間は誰もいない「空白」に見えますが、実際は両方を求める人の「重なり」です。派手に決めたい、でも運で決まったとは思われたくない。この二つは同じ人の中に同時にあります。そこで、必殺技の基本は相手の操作を奪わない「底上げ」にし、相手に干渉する大技はスタミナを大きく使う、よけられる切り札に絞りました。どちらも試合を止めずに発動します。撃てる回数はスタミナで縛り、「いつ撃つか」の判断そのものを実力にしています。</p>
        <p>市場の主張は、公表されている数字だけで裏を取っています。推測で埋めず、顧客数そのものではない数字は代理指標だと明記しました。この企画書は、社外のワークショップでもらった指摘をもとに作り直した版です。指摘は、文字で詰めすぎている、なぜ面白いのかを自分で主張できていない、両極端にいるお客さんを連れてこられるか、という趣旨でした。そこで、面白さの核を1枚で言い切るページをコンセプトの次に置き、文章を削って図を増やし、何を捨てて何を残すかをはっきり書きました。</p>
        <div class="links"><a class="lnk solid" href="docs/real-or-ultra.pdf">企画書を読む（PDF・15ページ）</a></div>
      </div>
      <div class="ba">
        <h4>作り直す前と後</h4>
        <p>市場の真ん中を「誰もいない空白」と書いていたのを、「両方を求める同じ人がいる重なり」に書き直しました。どちらも市場分析のページです。</p>
        <div class="media">
          <figure><img src="__real_before__" alt="作り直す前の市場分析。リアル路線と超次元路線の間を「融合領域（空白）」と書いている"><figcaption><b>前</b>ワークショップに出した版（2026年6月・5ページ）</figcaption></figure>
          <figure><img src="__real_after__" alt="作り直した後の市場分析。真ん中を「重なる領域」とし、両方を求める同じ人を狙うと書いている"><figcaption><b>後</b>作り直した版（2026年10月・15ページ）</figcaption></figure>
        </div>
      </div>
    </article>
  </div>
</section>

<section class="band tint" id="tools">
  <div class="in">
    <div class="sh">
      <div class="rule"></div>
      <h2>つくったツール</h2>
      <p>5本とも、まず自分で使う道具として作りました。</p>
    </div>

    <nav class="byobu" aria-label="つくったツールの一覧">
      <ol class="byobu-track">
        <li class="pn"><a href="#t-brawl"><span class="pn-no" aria-hidden="true">壱</span><span class="pn-img"><img src="__shot_brawl__" alt=""></span><b>ブロスタ ピック提案</b><span class="pn-c">マップごとの勝率でピックを提案</span></a></li>
        <li class="pn"><a href="#t-dame"><span class="pn-no" aria-hidden="true">弐</span><span class="pn-img"><img src="__shot_dame__" alt=""></span><b>ダメージ計算</b><span class="pn-c">対戦中にダメージと確定数をすぐ出す</span></a></li>
        <li class="pn"><a href="#t-pogo"><span class="pn-no" aria-hidden="true">参</span><span class="pn-img"><img src="__shot_pogo__" alt=""></span><b>Pokémon GO 個体値</b><span class="pn-c">CP・HP・強化状況から個体値を逆算</span></a></li>
        <li class="pn"><a href="#t-prism"><span class="pn-no" aria-hidden="true">肆</span><span class="pn-img"><img src="__shot_prism__" alt=""></span><b>Prism 決算分析</b><span class="pn-c">日米欧の決算を取り込んで図にする</span></a></li>
        <li class="pn"><a href="#t-drill"><span class="pn-no" aria-hidden="true">伍</span><span class="pn-img"><img src="__shot_drill__" alt=""></span><b>演習ドリル</b><span class="pn-c">問題を毎回作るWebテストの模試</span></a></li>
      </ol>
    </nav>

    <article id="t-brawl" class="work">
      <div class="body">
        <h3>ブロスタ ピック提案ツール</h3>
        <p class="role">個人開発 / 対戦データ分析</p>
        <dl class="fit">
          <div><dt>使う人</dt><dd>『ブロスタ』で中級者くらいになり、ガチバトルをやりたくなった人</dd></div>
          <div><dt>困っていたこと</dt><dd>キャラが多く選ぶ時間も短いので、キャラ同士やマップとの相性を知らないと、勝ちやすいキャラを選べない</dd></div>
          <div><dt>作ったもの</dt><dd>マップごとの勝率から、BANの候補と次に選ぶブロウラーを提案するツール</dd></div>
        </dl>
        <p>まず数字を集めることから始めました。</p>
        <p>公式APIには「マップ別の全試合」を取る方法がなく、取得できるのは1プレイヤーの直近25戦だけです。そこで、ランキング上位のプレイヤーを出発点に、その対戦相手、さらにその相手…と対戦履歴をたどって集める仕組みにしました。1試合から両チーム6人のブロウラーと勝敗が取れ、同じ試合に出てきたプレイヤーがまた次の出発点になるので、重複を除きながら雪だるま式に増えていきます。ツールを開いたときに前回の続きから集める仕組みで、2026年6月から10月9日までに約71万試合を集めました。公開版の提案には、そのうち直近60日のガチバトル（約7.6万試合）だけを使っています。</p>
        <div class="metrics">
          <div><b>75,623</b><span>試合（直近60日のガチバトル）</span></div>
          <div><b>34</b><span>集計したマップ</span></div>
          <div><b>65,731</b><span>相性ペア</span></div>
          <div><b>24,484</b><span>シナジーペア</span></div>
        </div>
        <p class="stack">TypeScript / Node.js / node:sqlite / ローカル版は開いたときに続きを取得（公開版は2026年10月9日時点の集計）</p>
        <div class="links"><a class="lnk solid" href="apps/brawl/">ブラウザで実際に触る</a></div>
      </div>
      <div class="media">
        <figure><img src="__shot_brawl__" alt="BAN候補と次のピック推薦。各ブロウラーの勝率と出現率を並べて表示する"><figcaption>BAN候補と次のピック推薦</figcaption></figure>
      </div>
    </article>

    <article id="t-dame" class="work flip">
      <div class="media">
        <figure><img src="__shot_dame__" alt="ダメージ計算の結果。与ダメージの幅と確定数を即座に出す"><figcaption>ダメージ計算の結果と確定数</figcaption></figure>
      </div>
      <div class="body">
        <h3>ポケモンチャンピオンズ ダメージ計算ツール</h3>
        <p class="role">個人開発 / 対戦支援</p>
        <dl class="fit">
          <div><dt>使う人</dt><dd>『ポケモンチャンピオンズ』で対戦する人</dd></div>
          <div><dt>困っていたこと</dt><dd>対戦中は数秒で判断したいのに、相手の持ち物や技がわからないまま計算することになる</dd></div>
          <div><dt>作ったもの</dt><dd>ダメージと確定数をすぐ出す計算ツール。図鑑から、実際の対戦での技・持ち物の採用率も引ける</dd></div>
        </dl>
        <p>全1,025匹の種族値・技・特性・持ち物・タイプ相性を踏まえてダメージを計算し、確定数まで出します。対戦中に開いて数秒で答えが欲しいツールなので、立ち絵つきで目的のポケモンに迷わず辿り着けることを優先しました。</p>
        <p class="stack">React / Vite</p>
      </div>
    </article>

    <article id="t-pogo" class="work">
      <div class="body">
        <h3>Pokémon GO 個体値チェッカー / チームビルダー</h3>
        <p class="role">個人開発 / 対戦支援</p>
        <dl class="fit">
          <div><dt>使う人</dt><dd>Pokémon GO のリーグ対戦をする人</dd></div>
          <div><dt>困っていたこと</dt><dd>どの個体を強化すべきか、ゲーム内のCPとHPだけでは判断できない</dd></div>
          <div><dt>作ったもの</dt><dd>個体値を逆算してリーグごとの順位を出し、編成の候補まで組めるツール</dd></div>
        </dl>
        <p>同じポケモンでも、Pokémon GO は数値体系がまったく別のゲームです。強さの指標はCPと強化レベル、個体値は0〜15の3値、タイプ相性は2倍ではなく約1.6倍刻み。だから既存のツールを流用せず、別プロジェクトとして設計し直しました。</p>
        <ul class="pts">
          <li>CP・HP・強化状況から個体値の候補を逆算し、リーグごとの順位を出す</li>
          <li>リーグ別のランキング上位、技構成、タイプ相性、1対1の相性を加味した編成支援</li>
        </ul>
        <p class="stack">Web アプリ / PvPoke のリーグ別ランキングを取り込み</p>
      </div>
      <div class="media">
        <figure><img src="__shot_pogo__" alt="個体値ランク。0〜15の個体値からリーグ別の順位を算出する"><figcaption>個体値からリーグ別の順位を算出</figcaption></figure>
      </div>
    </article>

    <article id="t-prism" class="work flip">
      <div class="media">
        <figure><img src="__shot_prism__" alt="決算サマリー。主要指標と6軸スコア、財務三表の図示"><figcaption>決算サマリー（表示はサンプルデータ）</figcaption></figure>
      </div>
      <div class="body">
        <h3>Prism — 決算分析ツール</h3>
        <p class="role">個人開発 / 財務データ可視化</p>
        <dl class="fit">
          <div><dt>使う人</dt><dd>企業研究をする就活生（まず自分）</dd></div>
          <div><dt>困っていたこと</dt><dd>決算書は会社や会計基準ごとに書き方が違い、横に並べて比べにくい</dd></div>
          <div><dt>作ったもの</dt><dd>財務三表を図にし、60以上の指標と分析レポートを自動で出すツール</dd></div>
        </dl>
        <p>企業研究のために作りました。金融庁のEDINET（約5,100社、うち上場は約3,800社）、米国のSEC EDGAR（約8,000社）、欧州の企業が出しているXBRL（約4,100社）から、社名で検索してそのまま取り込めます。スキャンされた画像のPDFも文字認識で読み取れます。三表を図にし、ROEやPBRなど60以上の指標を計算したうえで、「なぜその数字になったのか」まで書いたレポートを出します。</p>
        <p>いちばん怖いのは、取り込みの誤りに気づかないまま分析を進めてしまうことです。だから取り込んだ数字は貸借一致やキャッシュフローの整合で自動的に検算し、日本42社・米国14社・欧州10社の実在の決算を取り込み直す回帰テストを、直すたびに回しています。</p>
        <figure class="demo demo-chart" data-demo="chart">
          <figcaption><b>触れる実演</b>日立製作所の売上収益（5期）。点に触れると数字が出ます</figcaption>
          <div class="dc-plot"></div>
          <table class="dc-data">
            <caption>株式会社日立製作所 売上収益（IFRS・百万円）</caption>
            <thead><tr><th scope="col">決算期</th><th scope="col">売上収益</th></tr></thead>
            <tbody>
              <tr><th scope="row">2022年3月期</th><td>10,264,602</td></tr>
              <tr><th scope="row">2023年3月期</th><td>10,881,150</td></tr>
              <tr><th scope="row">2024年3月期</th><td>9,728,716</td></tr>
              <tr><th scope="row">2025年3月期</th><td>9,783,370</td></tr>
              <tr><th scope="row">2026年3月期</th><td>10,586,781</td></tr>
            </tbody>
          </table>
          <p class="src">出典：EDINET（<a href="https://disclosure2.edinet-fsa.go.jp/">https://disclosure2.edinet-fsa.go.jp/</a>）株式会社日立製作所 有価証券報告書（2026年3月期）「主要な経営指標等の推移」をもとに作者作成。<a href="https://www.digital.go.jp/resources/open_data/public_data_license_v1.0">公共データ利用規約 第1.0版（PDL1.0）</a></p>
        </figure>
        <div class="metrics">
          <div><b>60+</b><span>算出指標</span></div>
          <div><b>3</b><span>取り込める地域（日・米・欧）</span></div>
          <div><b>66</b><span>回帰テストに使う実在企業</span></div>
        </div>
        <p class="stack">React / TypeScript / EDINET・SEC EDGAR・ESEF 連携 / PDF取込・OCR / 自動レポート生成</p>
      </div>
    </article>

    <article id="t-drill" class="work">
      <div class="body">
        <h3>演習ドリル — Webテストの模試</h3>
        <p class="role">個人開発 / 学習支援</p>
        <dl class="fit">
          <div><dt>使う人</dt><dd>Webテストを受ける就活生（まず自分）</dd></div>
          <div><dt>困っていたこと</dt><dd>問題集は数が限られていて、繰り返すうちに答えを覚えてしまう</dd></div>
          <div><dt>作ったもの</dt><dd>問題を毎回その場で作るので、何度受けても同じ問題に当たらない模試</dd></div>
        </dl>
        <p>SPI・玉手箱・TG-WEB・CUBICなど7種類の試験を、本番と同じ画面構成と制限時間で受けられます。</p>
        <p>最初の版は、推測で決めた難度が本番よりずっと易しいものでした。そこで、試験ごとに公開されている実例や解説から形式と難度の基準を文書にまとめ、その基準に届かない問題は、すべて作り直すか削除しました。答えは総当たりで決め、生成とは別の解き方で自動的に解き直して照合しています。同じ仕組みで、日商簿記2級やビジネス会計検定2級などの資格試験の模試も作りました。</p>
        <p>あわせて、マーケティングと事業企画の判断を数字で練習するケース問題を42本作りました。1本は4つの判断の連続で、選ぶとその結果の数字と現場での考え方が出ます。答えを見ずにもう一度解き直して、正解が1つに決まるかを確かめています。</p>
        <div class="metrics">
          <div><b>7</b><span>Webテストの形式</span></div>
          <div><b>240+</b><span>非言語の問題の型</span></div>
          <div><b>42</b><span>マーケのケース問題</span></div>
          <div><b>3</b><span>資格試験の模試</span></div>
        </div>
        <div class="demo demo-q" data-demo="quiz">
          <div role="group" aria-labelledby="q-lg">
            <p class="q-lg" id="q-lg"><b>触れる実演</b>ケース問題の1問目（全4問の最初の判断）</p>
            <p class="q-set">駅前のカフェの店長として、平日ランチのお客さんを1日18人から30人に増やしたい。席は20、ランチは900円、広告費は月5万円。知らせが届いた人のうち、来てくれるのは1〜2%とする。来てくれた人は、会社員なら週2回、主婦・シニアなら月4回ほど通うとする。</p>
            <table class="q-tab">
              <thead><tr><th scope="col">近くにいる人</th><th scope="col">人数</th><th scope="col">平日の昼</th><th scope="col">ランチに出せる額</th></tr></thead>
              <tbody>
                <tr><th scope="row">オフィスの会社員</th><td data-l="人数">約3,000人</td><td data-l="平日の昼">昼休みに外で食べる人が多い</td><td data-l="出せる額">800〜1,000円</td></tr>
                <tr><th scope="row">大学生</th><td data-l="人数">約5,000人</td><td data-l="平日の昼">授業の合間。近くに400円の学食</td><td data-l="出せる額">400〜600円</td></tr>
                <tr><th scope="row">住宅地の主婦・シニア</th><td data-l="人数">約1,500世帯</td><td data-l="平日の昼">時間に余裕。徒歩15分</td><td data-l="出せる額">1,000〜1,500円（月に数回）</td></tr>
              </tbody>
            </table>
            <p class="q-ask">まず狙うのはどのグループ？</p>
            <div class="q-opts">
              <button type="button" data-g="◎" data-r="3,000人の1%（少なめに見ても）が週2回来れば、3,000×1%×2÷5日＝1日12人。18＋12＝30人で、ちょうど目標に届きます。">オフィスの会社員</button>
              <button type="button" data-g="△" data-r="人数はいちばん多いものの、出せる額が400〜600円。900円のランチは400円の学食に負けます。">大学生</button>
              <button type="button" data-g="○" data-r="1,500世帯の2%（多めに見ても）が月4回来ても、1,500×2%×4÷20日＝1日6人。目標の12人には足りません。">住宅地の主婦・シニア</button>
              <button type="button" data-g="×" data-r="月5万円が全員に薄く散って、一人ひとりに届く量が少なくなり、どの層にも響きません。">絞らずに全員に知らせる</button>
            </div>
            <p class="q-res" aria-live="polite"></p>
            <details class="q-ans"><summary>答えを見る</summary><p>選ぶもの：オフィスの会社員／大学生／住宅地の主婦・シニア／絞らずに全員に知らせる</p><p>答え：オフィスの会社員。3,000人の1%（少なめに見ても）が週2回来れば、3,000×1%×2÷5日＝1日12人。18＋12＝30人で、ちょうど目標に届きます。</p></details>
          </div>
          <p class="src">問題・数字はすべて練習用の設定で、作者が作ったものです。</p>
        </div>
        <p class="stack">React / Vite / TypeScript / 図は毎回計算してSVGで描画</p>
      </div>
      <div class="media">
        <figure><img src="__shot_drill__" alt="TG-WEB（従来型）の模試画面。展開図の問題と5つの選択肢、左下に残り時間"><figcaption>TG-WEB（従来型）の模試画面</figcaption></figure>
      </div>
    </article>
  </div>
</section>

<section class="band ink" id="analysis">
  <div class="in narrow">
  <div class="an-txt">
    <div class="sh">
      <div class="rule"></div>
      <h2>『イナズマイレブン 英雄たちのヴィクトリーロード』 — 必殺技はなぜ報酬として機能するのか</h2>
    </div>
    <p>この作品の必殺技は、演出である以上に、プレイヤーへの報酬として働いている、と捉えました。ただし報酬は、与えすぎれば価値が下がります。周回では圧倒している相手にも毎回必殺技を見せられ、あの衝撃が作業中の背景になっていく。これを演出の長さではなく、報酬の希少性の問題として整理しました。</p>
    <p>そのうえで改善案を2つ提案しています。拮抗した試合では、シュートの瞬間に攻守が同時にコースを選ぶ読み合いを入れ、必殺技を「勝ち取る」ものにする案。戦力差がはっきりした試合では、初回からオート進行を使えるようにして、必殺技を乱発しない案です。</p>
    <div class="links"><a class="lnk solid" href="docs/inazuma-report.pdf">レポートを読む（PDF・3ページ）</a></div>
  </div>
  </div>
</section>

<section class="band tint" id="approach">
  <div class="in">
    <div class="sh">
      <div class="rule"></div>
      <h2>仕事の進め方</h2>
    </div>
    <div class="grid4">
      <div class="card"><div class="n">一</div><h3>課題を自分で見つける</h3><p>違和感を覚えた時点で、まず何が起きているのかを言葉にする。</p><p class="ev"><b>実例</b>『ブロスタ』のガチバトルは選ぶ時間が短く、相性を知らないと勝ちやすいキャラを選べないと考えたところから作り始めた。</p></div>
      <div class="card"><div class="n">二</div><h3>数字で裏を取る</h3><p>他人が確かめられる形に落とす。</p><p class="ev"><b>実例</b>ピック提案に使った試合数（75,623試合）と集めた期間を、ツールの説明に書いた。</p></div>
      <div class="card"><div class="n">三</div><h3>形にする</h3><p>基準に届かなければ、調べ直して作り直す。</p><p class="ev"><b>実例</b>模試の最初の版は本番より易しかったので、公開されている実例から難度の基準を文書にし、届かない問題は作り直すか削除した。</p></div>
      <div class="card"><div class="n">四</div><h3>外の評価で作り直す</h3><p>評価されない可能性のある場所に、自分から出ていく。</p><p class="ev"><b>実例</b>「なぜ面白いのかを自分で主張できていない」という趣旨の指摘を受け、面白さの核を1枚で言い切るページを置き、文字の多いページを図と短い言葉に置き換えた。</p></div>
    </div>
  </div>
</section>

<section class="band" id="contact">
  <div class="in contact">
    <p class="vt-close" aria-hidden="true">一緒に、<br>面白いものを。</p>
    <div class="c-main">
      <h2>連絡先</h2>
      <div class="mail-row"><p class="mail" id="mail">taiga_tsuchi@icloud.com</p><button id="copy" type="button">アドレスを<br>コピー</button></div><span id="copy-live" class="sr-only" aria-live="polite"></span>
      <ul class="c-links">
        <li><a href="docs/dokanball.pdf"><span class="tag">PDF</span><span class="nm">企画書『ふくらめ！ドカンボール』</span></a></li>
        <li><a href="docs/real-or-ultra.pdf"><span class="tag">PDF</span><span class="nm">企画書『リアルか、超次元か』</span></a></li>
        <li><a href="docs/inazuma-report.pdf"><span class="tag">PDF</span><span class="nm">分析レポート『イナズマイレブン』</span></a></li>
        <li><a href="apps/brawl/"><span class="tag">Web</span><span class="nm">ブロスタ ピック提案ツール</span></a></li>
      </ul>
    </div>
  </div>
</section>
</main>

<footer>
  <div class="in">
    <span>&copy; 2026 Taiga Tsuchihashi</span>
    <span>All Rights Reserved</span>
    <span class="sp">最終更新 2026年12月</span>
  </div>
  <div class="in">
    <div class="rights">
      <p>本サイトで紹介している『ブロスタ』のピック提案ツールは、個人が制作した非公式のファンコンテンツです。Supercell とは一切関係がなく、Supercell による承認・後援を受けたものではありません。ゲーム内の名称・画像等の権利はすべて Supercell Oy に帰属します。</p>
      <p>This material is unofficial and is not endorsed by Supercell. For more information see Supercell&rsquo;s Fan Content Policy: <a href="https://www.supercell.com/fan-content-policy" target="_blank" rel="noopener noreferrer">www.supercell.com/fan-content-policy</a></p>
      <p>ダメージ計算・Pokémon GO のツールは個人が制作した非公式のツールで、株式会社ポケモン・任天堂・クリーチャーズ・ゲームフリーク・Scopely とは関係がなく、承認を受けたものではありません。©Pokémon/Nintendo/Creatures/GAME FREAK　ポケットモンスター・ポケモン・Pokémonは任天堂・クリーチャーズ・ゲームフリークの商標です。Pokémon GO：©Scopely Explore</p>
      <p>最初の画面の「遊」の字は、衡山毛筆フォント草書（青柳衡山）を使っています。</p>
      <p>その他、本サイトに掲載している各社の作品名・サービス名は、各権利者の商標または登録商標です。</p>
    </div>
  </div>
</footer>

<script src="assets/app.js?v=__APPV__" defer></script>
</body>
</html>
"""

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
import hashlib
V = os.path.join(SRC, "vendor")
APP = (";" + chr(10)).join([
    io.open(os.path.join(V, "lenis.min.js"), encoding="utf-8").read(),
    "window.HERO_GLYPH=" + io.open(os.path.join(SRC, "hero_glyph.json"), encoding="utf-8").read() + ";window.SECTION_GLYPHS=" + io.open(os.path.join(SRC, "section_glyphs.json"), encoding="utf-8").read(),
    io.open(os.path.join(SRC, "src", "site.js"), encoding="utf-8").read()])
# GSAP と墨のカーソルは別のファイル（読み込みが落ち着いてから site.js が読み込む）
MOT = (";" + chr(10)).join([io.open(os.path.join(V, f), encoding="utf-8").read() for f in ["gsap.min.js", "ScrollTrigger.min.js", "SplitText.min.js"]] + [io.open(os.path.join(SRC, "src", f), encoding="utf-8").read() for f in ["fluid.js"]] + [io.open(os.path.join(SRC, "src", "motion.js"), encoding="utf-8").read()])
io.open(os.path.join(SRC, "motion.js"), "w", encoding="utf-8").write(MOT)
APP = APP.replace("__MOTV__", hashlib.md5(MOT.encode()).hexdigest()[:8])
io.open(os.path.join(SRC, "app.js"), "w", encoding="utf-8").write(APP)
HTML = HTML.replace("__APPV__", hashlib.md5(APP.encode()).hexdigest()[:8])
HTML = HTML.replace("__STYLE__", io.open(os.path.join(SRC, "src", "style.css"), encoding="utf-8").read())
V = os.path.join(SRC, "vendor")
SIZES = json.load(open(os.path.join(SRC, "img", "sizes.json")))
for k, (w, h) in SIZES.items():
    HTML = HTML.replace('src="__%s__"' % k, 'src="assets/img/%s.webp" width="%d" height="%d" loading="lazy" decoding="async"' % (k, w, h))
import re
left = [t for t in ["__STYLE__", "__APPV__"] + ["__%s__" % k for k in SIZES] if t in HTML] + re.findall(r'src="__[a-z0-9_]+__"', HTML)
assert not left, "置き換え残り: %s" % left[:5]
io.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "list.html"), "w", encoding="utf-8").write(HTML)
print("written KB:", len(HTML.encode()) // 1024)
