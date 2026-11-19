# PDF用日本語フォント

`NotoSansJP-Regular.ttf` はGoogle FontsのNoto Sans JPを、ウェイト400の静的TrueTypeフォントへ変換したものです。日本語のPDF埋め込みに使用します。

- 取得元: https://github.com/google/fonts/tree/main/ofl/notosansjp
- ソース: https://raw.githubusercontent.com/google/fonts/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf
- ライセンス: SIL Open Font License 1.1（LICENSE.txt）
- 変換: fonttools 4.68.0、`fonttools varLib.instancer 'NotoSansJP[wght].ttf' wght=400 --output=NotoSansJP-Regular.ttf`

このフォントは配布物に含め、文字欠けを防ぐため、PDF生成時にフォント全体を埋め込みます。生成時の外部フォント取得は不要です。
