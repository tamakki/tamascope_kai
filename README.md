# Tamascope

Swiss Ephemerisをブラウザー上で実行する、シングルホロスコープの静的サイトです。

## ローカルで確認する

Node.js 22、Docker、curlを用意し、プロジェクト直下で実行します。初回はCソースと天体暦の取得に通信が必要です。

```sh
npm ci
npm run build:wasm
npm run prepare:coverage
npm run prepare:asteroids
npm run build
npm run preview
```

[ローカルプレビュー](http://127.0.0.1:4173/)を開きます。アプリ本体と初回の天体暦を保存した後はオフラインで使えます。追加の期間や小惑星の暦はオンラインで描画した際に取得・保存します。

ブラウザー検証は `npm run verify`（Edgeが必要）、ネイティブ版との照合は `npm run verify:ephemeris` で実行できます。

## GitHub Pages

公開リポジトリの Settings → Pages でソースに GitHub Actions を選びます。`main` にpushすると、Actionsの **Build and deploy GitHub Pages** が自動でビルドして `dist` を公開します。Actions画面から手動でも実行できます。公開サイトのソースリンクから、そのビルドに対応するコミットを確認できます。

## ライセンスとデータ

アプリのコードは [GNU AGPL v3](LICENSE) で公開します。Swiss Ephemerisの公式Cソース `v2.10.04` を同じビルド手順で取得し、Emscripten 4.0.20でWebAssembly化します。著作権とライセンスの通知は [Swiss Ephemeris通知](public/swiss-ephemeris-notice.txt) を参照してください。

天体暦は [公式リポジトリ](https://github.com/aloistr/swisseph) と公式README記載のミラー、同じ天体暦を収録する `@kuntay/swisseph-asteroids` から取得します。サインと天体のシンボルは既存プロジェクトのSVGを使用し、サビアンの日本語文言は提供者の公開許可を得て掲載しています。
