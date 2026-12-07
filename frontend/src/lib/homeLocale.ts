import type { HomeLocale } from './homeLanguage'

export {
  HOME_LOCALES,
  normalizeHomeLocale,
  readHomeLocale,
  storeHomeLocale,
} from './homeLanguage'
export type { HomeLocale } from './homeLanguage'

export interface HomeDemo {
  lecture: string
  channel: string
  caption: string
  time: string
  root: string
  nodes: string[]
  trust: string
}

export interface HomeCopy {
  pageTitle: string
  pageDescription: string
  ogLocale: string
  languageLabel: string
  navigationLabel: string
  menuLabel: string
  closeLabel: string
  controlsLabel: string
  nav: string[]
  login: string
  dashboard: string
  getStarted: string
  heroTitle: string
  heroDescription: string
  heroSecondary: string
  demoLabel: string
  demo: HomeDemo
  howTitle: string
  howDescription: string
  steps: { title: string; description: string }[]
  featuresTitle: string
  features: { title: string; description: string }[]
  limitsTitle: string
  limitsDescription: string
  limits: string[]
  footerDescription: string
  footerGroups: string[]
  productLinks: string[]
  accountLinks: string[]
  legalLinks: string[]
  paletteLabel: string
  palettes: string[]
  themeToDark: string
  themeToLight: string
  copyright: string
}

export const HOME_COPY: Record<HomeLocale, HomeCopy> = {
  en: {
    pageTitle: 'yt-mindmap — YouTube lectures as timestamped mind maps',
    pageDescription:
      'Paste a YouTube lecture link and get a mind map where every branch links back to the moment in the video it came from.',
    ogLocale: 'en_US',
    languageLabel: 'Language',
    navigationLabel: 'Main navigation',
    menuLabel: 'Open menu',
    closeLabel: 'Close menu',
    controlsLabel: 'Display',
    nav: ['How it works', 'Features', 'Limits'],
    login: 'Log in',
    dashboard: 'Dashboard',
    getStarted: 'Open workspace',
    heroTitle: 'Turn a lecture into a map you can check.',
    heroDescription:
      'Paste a YouTube link or upload a subtitle file. yt-mindmap builds a mind map from the transcript, and every branch keeps the line that supports it.',
    heroSecondary: 'See a sample map',
    demoLabel: 'Sample mind map: a root topic with five timestamped branches',
    demo: {
      lecture: 'Machine learning basics',
      channel: 'Stanford Online',
      caption: 'A validation set tells you how the model behaves on data it has never seen.',
      time: '11:24 / 1:02:31',
      root: 'Supervised learning',
      nodes: ['Definition', 'Labeled examples', 'Train / validation split', 'Overfitting', 'Regularization'],
      trust: 'Every branch keeps its transcript quote',
    },
    howTitle: 'Three steps, no note-taking.',
    howDescription:
      'The map is built from the transcript, not from a summary written on top of it.',
    steps: [
      { title: 'Add a lecture', description: 'Paste a YouTube link, or upload an .srt or .vtt file.' },
      { title: 'Read the transcript', description: 'The transcript is split into cues and sent in small batches.' },
      { title: 'Check the map', description: 'Each branch keeps a verbatim quote; branches without one are dropped.' },
    ],
    featuresTitle: 'What the map actually does.',
    features: [
      {
        title: 'Every branch opens its moment',
        description: 'Select a branch and the video seeks to the second it came from.',
      },
      {
        title: 'Claims need a source line',
        description: 'A generated branch is kept only when its quote appears in the transcript.',
      },
      {
        title: 'The map language is separate',
        description: 'Read the subtitles in one language and the map in another.',
      },
      {
        title: 'Hide, recall, reopen',
        description: 'Cover branches to test yourself; the app counts what you remembered.',
      },
    ],
    limitsTitle: 'What it does not do.',
    limitsDescription: 'A short list, so you know before you paste a link.',
    limits: [
      'A video needs subtitles. If YouTube has none, the owner can enable speech recognition — it is off by default.',
      'Gemini has a quota. When it is exhausted, the local extractor keeps working but produces plainer branches.',
      'There is no score, streak, or ranking. Self-check only counts branches.',
    ],
    footerDescription: 'A mind map for lectures, with timestamps and transcript quotes.',
    footerGroups: ['Product', 'Account', 'Legal'],
    productLinks: ['How it works', 'Features', 'Limits'],
    accountLinks: ['Log in', 'Create account', 'Dashboard'],
    legalLinks: ['Privacy', 'Terms', 'Contact'],
    paletteLabel: 'Palette',
    palettes: ['Sage', 'Slate', 'Terracotta'],
    themeToDark: 'Switch to dark theme',
    themeToLight: 'Switch to light theme',
    copyright: 'All rights reserved.',
  },
  vi: {
    pageTitle: 'yt-mindmap — Bài giảng YouTube thành sơ đồ có mốc thời gian',
    pageDescription:
      'Dán link bài giảng YouTube để nhận sơ đồ tư duy, mỗi nhánh mở đúng đoạn video đã tạo ra nó.',
    ogLocale: 'vi_VN',
    languageLabel: 'Ngôn ngữ',
    navigationLabel: 'Điều hướng chính',
    menuLabel: 'Mở menu',
    closeLabel: 'Đóng menu',
    controlsLabel: 'Hiển thị',
    nav: ['Cách hoạt động', 'Tính năng', 'Giới hạn'],
    login: 'Đăng nhập',
    dashboard: 'Bảng điều khiển',
    getStarted: 'Mở workspace',
    heroTitle: 'Biến bài giảng thành sơ đồ có thể kiểm chứng.',
    heroDescription:
      'Dán link YouTube hoặc tải tệp phụ đề. yt-mindmap dựng sơ đồ từ lời giảng, và mỗi nhánh giữ lại câu nói đã tạo ra nó.',
    heroSecondary: 'Xem sơ đồ mẫu',
    demoLabel: 'Sơ đồ mẫu: một chủ đề gốc với năm nhánh có mốc thời gian',
    demo: {
      lecture: 'Kiến thức cơ bản về học máy',
      channel: 'Stanford Online',
      caption: 'Tập kiểm định cho biết mô hình xử lý dữ liệu chưa từng thấy như thế nào.',
      time: '11:24 / 1:02:31',
      root: 'Học có giám sát',
      nodes: ['Định nghĩa', 'Ví dụ có nhãn', 'Chia tập huấn luyện / kiểm định', 'Quá khớp', 'Điều chuẩn hóa'],
      trust: 'Mỗi nhánh đều giữ câu trích từ phụ đề',
    },
    howTitle: 'Ba bước, không cần ghi chép.',
    howDescription: 'Sơ đồ được dựng từ phụ đề, không phải từ một bản tóm tắt viết đè lên.',
    steps: [
      { title: 'Thêm bài giảng', description: 'Dán link YouTube, hoặc tải tệp .srt hay .vtt.' },
      { title: 'Đọc phụ đề', description: 'Phụ đề được chia thành từng đoạn và gửi theo lô nhỏ.' },
      { title: 'Kiểm tra sơ đồ', description: 'Mỗi nhánh giữ một câu trích nguyên văn; nhánh không có câu đó sẽ bị bỏ.' },
    ],
    featuresTitle: 'Sơ đồ thực sự làm được gì.',
    features: [
      {
        title: 'Mỗi nhánh mở đúng đoạn',
        description: 'Chọn một nhánh, video tua tới đúng giây đã tạo ra nó.',
      },
      {
        title: 'Ý phải có câu nói gốc',
        description: 'Nhánh chỉ được giữ khi câu trích xuất hiện trong phụ đề.',
      },
      {
        title: 'Ngôn ngữ sơ đồ tách riêng',
        description: 'Đọc phụ đề một ngôn ngữ và xem sơ đồ bằng ngôn ngữ khác.',
      },
      {
        title: 'Che, nhớ lại, mở ra',
        description: 'Che nhánh để tự kiểm; ứng dụng chỉ đếm số nhánh bạn nhớ được.',
      },
    ],
    limitsTitle: 'Những gì nó không làm.',
    limitsDescription: 'Danh sách ngắn, để bạn biết trước khi dán link.',
    limits: [
      'Video cần có phụ đề. Nếu YouTube không có, chủ dự án có thể bật nhận dạng giọng nói — mặc định tắt.',
      'Gemini có hạn mức. Khi hết hạn mức, bộ trích xuất cục bộ vẫn chạy nhưng nhánh thô hơn.',
      'Không có điểm, chuỗi ngày hay xếp hạng. Tự kiểm chỉ đếm số nhánh.',
    ],
    footerDescription: 'Sơ đồ tư duy cho bài giảng, có mốc thời gian và trích dẫn từ phụ đề.',
    footerGroups: ['Sản phẩm', 'Tài khoản', 'Pháp lý'],
    productLinks: ['Cách hoạt động', 'Tính năng', 'Giới hạn'],
    accountLinks: ['Đăng nhập', 'Tạo tài khoản', 'Bảng điều khiển'],
    legalLinks: ['Quyền riêng tư', 'Điều khoản', 'Liên hệ'],
    paletteLabel: 'Bảng màu',
    palettes: ['Xanh sage', 'Xám slate', 'Đất nung'],
    themeToDark: 'Chuyển sang giao diện tối',
    themeToLight: 'Chuyển sang giao diện sáng',
    copyright: 'Đã đăng ký bản quyền.',
  },
  es: {
    pageTitle: 'yt-mindmap — Clases de YouTube como mapas con marcas de tiempo',
    pageDescription:
      'Pega el enlace de una clase de YouTube y obtén un mapa mental donde cada rama vuelve al momento del video que la originó.',
    ogLocale: 'es_ES',
    languageLabel: 'Idioma',
    navigationLabel: 'Navegación principal',
    menuLabel: 'Abrir menú',
    closeLabel: 'Cerrar menú',
    controlsLabel: 'Pantalla',
    nav: ['Cómo funciona', 'Funciones', 'Límites'],
    login: 'Iniciar sesión',
    dashboard: 'Panel',
    getStarted: 'Abrir espacio',
    heroTitle: 'Convierte una clase en un mapa que puedes comprobar.',
    heroDescription:
      'Pega un enlace de YouTube o sube un archivo de subtítulos. yt-mindmap construye el mapa desde la transcripción y cada rama conserva la frase que la respalda.',
    heroSecondary: 'Ver un mapa de ejemplo',
    demoLabel: 'Mapa mental de ejemplo: un tema raíz con cinco ramas con marca de tiempo',
    demo: {
      lecture: 'Fundamentos del aprendizaje automático',
      channel: 'Stanford Online',
      caption: 'El conjunto de validación muestra cómo se comporta el modelo con datos que nunca ha visto.',
      time: '11:24 / 1:02:31',
      root: 'Aprendizaje supervisado',
      nodes: ['Definición', 'Ejemplos etiquetados', 'División entrenamiento / validación', 'Sobreajuste', 'Regularización'],
      trust: 'Cada rama conserva su cita de la transcripción',
    },
    howTitle: 'Tres pasos, sin tomar apuntes.',
    howDescription:
      'El mapa se construye desde la transcripción, no desde un resumen escrito encima.',
    steps: [
      { title: 'Añade una clase', description: 'Pega un enlace de YouTube o sube un archivo .srt o .vtt.' },
      { title: 'Lee la transcripción', description: 'La transcripción se divide en fragmentos y se envía en lotes pequeños.' },
      { title: 'Revisa el mapa', description: 'Cada rama conserva una cita literal; las ramas sin cita se descartan.' },
    ],
    featuresTitle: 'Lo que el mapa hace de verdad.',
    features: [
      {
        title: 'Cada rama abre su momento',
        description: 'Selecciona una rama y el video salta al segundo del que salió.',
      },
      {
        title: 'Las afirmaciones necesitan una cita',
        description: 'Una rama solo se conserva si su cita aparece en la transcripción.',
      },
      {
        title: 'El idioma del mapa es aparte',
        description: 'Lee los subtítulos en un idioma y el mapa en otro.',
      },
      {
        title: 'Oculta, recuerda, reabre',
        description: 'Tapa ramas para ponerte a prueba; la app solo cuenta las que recordaste.',
      },
    ],
    limitsTitle: 'Lo que no hace.',
    limitsDescription: 'Una lista corta, para que lo sepas antes de pegar un enlace.',
    limits: [
      'El video necesita subtítulos. Si YouTube no tiene, el propietario puede activar el reconocimiento de voz; está desactivado por defecto.',
      'Gemini tiene cuota. Cuando se agota, el extractor local sigue funcionando pero produce ramas más simples.',
      'No hay puntuación, rachas ni clasificación. El autochequeo solo cuenta ramas.',
    ],
    footerDescription: 'Un mapa mental para clases, con marcas de tiempo y citas de la transcripción.',
    footerGroups: ['Producto', 'Cuenta', 'Legal'],
    productLinks: ['Cómo funciona', 'Funciones', 'Límites'],
    accountLinks: ['Iniciar sesión', 'Crear cuenta', 'Panel'],
    legalLinks: ['Privacidad', 'Términos', 'Contacto'],
    paletteLabel: 'Paleta',
    palettes: ['Salvia', 'Pizarra', 'Terracota'],
    themeToDark: 'Cambiar al tema oscuro',
    themeToLight: 'Cambiar al tema claro',
    copyright: 'Todos los derechos reservados.',
  },
  fr: {
    pageTitle: 'yt-mindmap — Des cours YouTube en cartes horodatées',
    pageDescription:
      'Collez le lien d’un cours YouTube et obtenez une carte mentale dont chaque branche renvoie au moment de la vidéo qui l’a produite.',
    ogLocale: 'fr_FR',
    languageLabel: 'Langue',
    navigationLabel: 'Navigation principale',
    menuLabel: 'Ouvrir le menu',
    closeLabel: 'Fermer le menu',
    controlsLabel: 'Affichage',
    nav: ['Fonctionnement', 'Fonctions', 'Limites'],
    login: 'Connexion',
    dashboard: 'Tableau de bord',
    getStarted: 'Ouvrir l’espace',
    heroTitle: 'Transformez un cours en carte vérifiable.',
    heroDescription:
      'Collez un lien YouTube ou importez un fichier de sous-titres. yt-mindmap construit la carte à partir de la transcription, et chaque branche garde la phrase qui la soutient.',
    heroSecondary: 'Voir une carte d’exemple',
    demoLabel: 'Carte mentale d’exemple : un sujet racine et cinq branches horodatées',
    demo: {
      lecture: 'Bases du machine learning',
      channel: 'Stanford Online',
      caption: 'L’ensemble de validation montre comment le modèle se comporte sur des données qu’il n’a jamais vues.',
      time: '11:24 / 1:02:31',
      root: 'Apprentissage supervisé',
      nodes: ['Définition', 'Exemples étiquetés', 'Partition entraînement / validation', 'Surapprentissage', 'Régularisation'],
      trust: 'Chaque branche garde sa citation de la transcription',
    },
    howTitle: 'Trois étapes, sans prendre de notes.',
    howDescription:
      'La carte est construite à partir de la transcription, pas d’un résumé écrit par-dessus.',
    steps: [
      { title: 'Ajoutez un cours', description: 'Collez un lien YouTube ou importez un fichier .srt ou .vtt.' },
      { title: 'Lisez la transcription', description: 'La transcription est découpée en segments et envoyée par petits lots.' },
      { title: 'Vérifiez la carte', description: 'Chaque branche garde une citation exacte ; celles qui n’en ont pas sont retirées.' },
    ],
    featuresTitle: 'Ce que la carte fait réellement.',
    features: [
      {
        title: 'Chaque branche ouvre son moment',
        description: 'Sélectionnez une branche : la vidéo saute à la seconde d’où elle vient.',
      },
      {
        title: 'Une affirmation a besoin d’une citation',
        description: 'Une branche n’est gardée que si sa citation figure dans la transcription.',
      },
      {
        title: 'La langue de la carte est distincte',
        description: 'Lisez les sous-titres dans une langue et la carte dans une autre.',
      },
      {
        title: 'Masquez, rappelez, rouvrez',
        description: 'Cachez des branches pour vous tester ; l’app compte seulement celles dont vous vous souvenez.',
      },
    ],
    limitsTitle: 'Ce qu’elle ne fait pas.',
    limitsDescription: 'Une courte liste, à lire avant de coller un lien.',
    limits: [
      'La vidéo doit avoir des sous-titres. Si YouTube n’en a pas, le propriétaire peut activer la reconnaissance vocale ; elle est désactivée par défaut.',
      'Gemini a un quota. Une fois épuisé, l’extracteur local continue mais produit des branches plus simples.',
      'Pas de score, de série ni de classement. L’auto-évaluation compte seulement les branches.',
    ],
    footerDescription: 'Une carte mentale pour les cours, avec horodatages et citations de la transcription.',
    footerGroups: ['Produit', 'Compte', 'Mentions légales'],
    productLinks: ['Fonctionnement', 'Fonctions', 'Limites'],
    accountLinks: ['Connexion', 'Créer un compte', 'Tableau de bord'],
    legalLinks: ['Confidentialité', 'Conditions', 'Contact'],
    paletteLabel: 'Palette',
    palettes: ['Sauge', 'Ardoise', 'Terre cuite'],
    themeToDark: 'Passer au thème sombre',
    themeToLight: 'Passer au thème clair',
    copyright: 'Tous droits réservés.',
  },
  zh: {
    pageTitle: 'yt-mindmap — 把 YouTube 课程变成带时间戳的思维导图',
    pageDescription:
      '粘贴 YouTube 课程链接，得到一张思维导图；每个分支都能回到视频中产生它的位置。',
    ogLocale: 'zh_CN',
    languageLabel: '语言',
    navigationLabel: '主导航',
    menuLabel: '打开菜单',
    closeLabel: '关闭菜单',
    controlsLabel: '显示',
    nav: ['使用方式', '功能', '限制'],
    login: '登录',
    dashboard: '控制面板',
    getStarted: '打开工作区',
    heroTitle: '把一节课变成可以核对的导图。',
    heroDescription:
      '粘贴 YouTube 链接，或上传 .srt / .vtt 字幕文件。yt-mindmap 根据字幕构建导图，每个分支都保留支撑它的原句。',
    heroSecondary: '查看示例导图',
    demoLabel: '示例思维导图：一个根主题和五个带时间戳的分支',
    demo: {
      lecture: '机器学习基础',
      channel: 'Stanford Online',
      caption: '验证集展示模型在从未见过的数据上表现如何。',
      time: '11:24 / 1:02:31',
      root: '监督学习',
      nodes: ['定义', '带标签的示例', '训练集 / 验证集划分', '过拟合', '正则化'],
      trust: '每个分支都保留字幕原文',
    },
    howTitle: '三个步骤，不用记笔记。',
    howDescription: '导图来自字幕本身，而不是在字幕上另写一份摘要。',
    steps: [
      { title: '添加课程', description: '粘贴 YouTube 链接，或上传 .srt 或 .vtt 文件。' },
      { title: '读取字幕', description: '字幕被切成小段，分批发送。' },
      { title: '检查导图', description: '每个分支保留一句原文；找不到原文的分支会被删除。' },
    ],
    featuresTitle: '导图实际能做什么。',
    features: [
      {
        title: '每个分支打开对应片段',
        description: '选择一个分支，视频会跳到它来源的那一秒。',
      },
      {
        title: '论点需要原句支撑',
        description: '只有在字幕中找到引用的分支才会保留。',
      },
      {
        title: '导图语言独立',
        description: '可以用一种语言看字幕，用另一种语言看导图。',
      },
      {
        title: '遮住、回忆、再打开',
        description: '遮住分支自测；应用只统计你记住的分支数量。',
      },
    ],
    limitsTitle: '它不做什么。',
    limitsDescription: '一份短清单，粘贴链接前先看看。',
    limits: [
      '视频需要字幕。YouTube 没有字幕时，项目所有者可以开启语音识别；该功能默认关闭。',
      'Gemini 有配额。配额用完后，本地提取器仍可工作，但生成的分支更简单。',
      '没有分数、连续天数或排名。自测只统计分支数量。',
    ],
    footerDescription: '面向课程学习的思维导图，带时间戳和字幕引用。',
    footerGroups: ['产品', '账户', '法律'],
    productLinks: ['使用方式', '功能', '限制'],
    accountLinks: ['登录', '创建账户', '控制面板'],
    legalLinks: ['隐私', '条款', '联系'],
    paletteLabel: '配色',
    palettes: ['鼠尾草', '石板灰', '陶土'],
    themeToDark: '切换到深色主题',
    themeToLight: '切换到浅色主题',
    copyright: '保留所有权利。',
  },
  ja: {
    pageTitle: 'yt-mindmap — YouTube 講義をタイムスタンプ付きのマインドマップに',
    pageDescription:
      'YouTube 講義のリンクを貼ると、各ブランチが動画の該当箇所に戻れるマインドマップができます。',
    ogLocale: 'ja_JP',
    languageLabel: '言語',
    navigationLabel: 'メインナビゲーション',
    menuLabel: 'メニューを開く',
    closeLabel: 'メニューを閉じる',
    controlsLabel: '表示',
    nav: ['使い方', '機能', '制限'],
    login: 'ログイン',
    dashboard: 'ダッシュボード',
    getStarted: 'ワークスペースを開く',
    heroTitle: '講義を、検証できるマップに。',
    heroDescription:
      'YouTube のリンクを貼るか、.srt / .vtt の字幕ファイルをアップロードします。yt-mindmap は字幕からマップを作り、各ブランチに根拠の文を残します。',
    heroSecondary: 'サンプルを見る',
    demoLabel: 'サンプルのマインドマップ：ルートと、タイムスタンプ付きの 5 つのブランチ',
    demo: {
      lecture: '機械学習の基礎',
      channel: 'Stanford Online',
      caption: '検証セットを見れば、モデルが未見のデータでどう振る舞うか分かります。',
      time: '11:24 / 1:02:31',
      root: '教師あり学習',
      nodes: ['定義', 'ラベル付きの例', '訓練 / 検証の分割', '過学習', '正則化'],
      trust: '各ブランチが字幕の引用を保持します',
    },
    howTitle: '3 ステップ、ノートは不要。',
    howDescription: 'マップは要約ではなく、字幕そのものから作られます。',
    steps: [
      { title: '講義を追加', description: 'YouTube のリンクを貼るか、.srt / .vtt ファイルをアップロードします。' },
      { title: '字幕を読む', description: '字幕を小さな区間に分け、少しずつ送ります。' },
      { title: 'マップを確認', description: '各ブランチは原文の引用を保持します。引用がないブランチは削除されます。' },
    ],
    featuresTitle: 'マップに実際できること。',
    features: [
      {
        title: '各ブランチが該当箇所を開く',
        description: 'ブランチを選ぶと、動画がその秒に移動します。',
      },
      {
        title: '主張には根拠の文が必要',
        description: '引用が字幕に見つかるブランチだけが残ります。',
      },
      {
        title: 'マップの言語は別に選べる',
        description: '字幕をある言語で読み、マップを別の言語で見られます。',
      },
      {
        title: '隠す、思い出す、開く',
        description: 'ブランチを隠して自習できます。数えるのは覚えたブランチだけです。',
      },
    ],
    limitsTitle: 'できないこと。',
    limitsDescription: 'リンクを貼る前に読む、短いリストです。',
    limits: [
      '動画に字幕が必要です。YouTube に字幕がない場合、所有者が音声認識を有効にできます（既定ではオフ）。',
      'Gemini には上限があります。上限に達するとローカル抽出は動きますが、ブランチは簡素になります。',
      '点数、連続記録、順位はありません。セルフチェックはブランチの数だけを数えます。',
    ],
    footerDescription: '講義のためのマインドマップ。タイムスタンプと字幕の引用付き。',
    footerGroups: ['製品', 'アカウント', '法務'],
    productLinks: ['使い方', '機能', '制限'],
    accountLinks: ['ログイン', 'アカウント作成', 'ダッシュボード'],
    legalLinks: ['プライバシー', '利用規約', 'お問い合わせ'],
    paletteLabel: '配色',
    palettes: ['セージ', 'スレート', 'テラコッタ'],
    themeToDark: 'ダークテーマに切り替え',
    themeToLight: 'ライトテーマに切り替え',
    copyright: '無断転載を禁じます。',
  },
  ko: {
    pageTitle: 'yt-mindmap — YouTube 강의를 타임스탬프 마인드맵으로',
    pageDescription:
      'YouTube 강의 링크를 붙여 넣으면 각 가지가 영상의 해당 순간으로 돌아가는 마인드맵이 만들어집니다.',
    ogLocale: 'ko_KR',
    languageLabel: '언어',
    navigationLabel: '주요 메뉴',
    menuLabel: '메뉴 열기',
    closeLabel: '메뉴 닫기',
    controlsLabel: '표시',
    nav: ['사용 방법', '기능', '제한'],
    login: '로그인',
    dashboard: '대시보드',
    getStarted: '워크스페이스 열기',
    heroTitle: '강의를 확인 가능한 지도로.',
    heroDescription:
      'YouTube 링크를 붙여 넣거나 .srt / .vtt 자막 파일을 올리세요. yt-mindmap은 자막에서 지도를 만들고, 각 가지에 근거 문장을 남깁니다.',
    heroSecondary: '예시 지도 보기',
    demoLabel: '예시 마인드맵: 루트 주제와 타임스탬프가 있는 가지 다섯 개',
    demo: {
      lecture: '머신러닝 기초',
      channel: 'Stanford Online',
      caption: '검증 세트는 모델이 한 번도 본 적 없는 데이터에서 어떻게 동작하는지 보여 줍니다.',
      time: '11:24 / 1:02:31',
      root: '지도 학습',
      nodes: ['정의', '레이블 예시', '훈련 / 검증 분할', '과적합', '정규화'],
      trust: '각 가지가 자막 인용을 유지합니다',
    },
    howTitle: '세 단계, 필기 없음.',
    howDescription: '지도는 요약이 아니라 자막 자체에서 만들어집니다.',
    steps: [
      { title: '강의 추가', description: 'YouTube 링크를 붙여 넣거나 .srt / .vtt 파일을 올리세요.' },
      { title: '자막 읽기', description: '자막을 작은 구간으로 나눠 조금씩 보냅니다.' },
      { title: '지도 확인', description: '각 가지는 원문 인용을 유지합니다. 인용이 없는 가지는 삭제됩니다.' },
    ],
    featuresTitle: '지도가 실제로 하는 일.',
    features: [
      {
        title: '각 가지가 해당 순간을 엽니다',
        description: '가지를 선택하면 영상이 그 장면으로 이동합니다.',
      },
      {
        title: '주장에는 근거 문장이 필요합니다',
        description: '인용이 자막에 있는 가지만 남습니다.',
      },
      {
        title: '지도 언어는 따로',
        description: '자막은 한 언어로, 지도는 다른 언어로 볼 수 있습니다.',
      },
      {
        title: '가리고, 떠올리고, 다시 열기',
        description: '가지를 가려 스스로 점검하세요. 앱은 기억한 가지 수만 셉니다.',
      },
    ],
    limitsTitle: '하지 않는 일.',
    limitsDescription: '링크를 붙이기 전에 보는 짧은 목록입니다.',
    limits: [
      '영상에 자막이 필요합니다. YouTube에 자막이 없으면 소유자가 음성 인식을 켤 수 있으며 기본값은 꺼짐입니다.',
      'Gemini에는 할당량이 있습니다. 소진되면 로컬 추출기는 계속 작동하지만 가지가 더 단순해집니다.',
      '점수, 연속 기록, 순위는 없습니다. 자기 점검은 가지 수만 셉니다.',
    ],
    footerDescription: '강의를 위한 마인드맵. 타임스탬프와 자막 인용 포함.',
    footerGroups: ['제품', '계정', '법적 고지'],
    productLinks: ['사용 방법', '기능', '제한'],
    accountLinks: ['로그인', '계정 만들기', '대시보드'],
    legalLinks: ['개인정보', '이용약관', '문의'],
    paletteLabel: '색상',
    palettes: ['세이지', '슬레이트', '테라코타'],
    themeToDark: '다크 테마로 전환',
    themeToLight: '라이트 테마로 전환',
    copyright: '모든 권리 보유.',
  },
  hi: {
    pageTitle: 'yt-mindmap — YouTube व्याख्यान, समय-चिह्न वाले माइंड मैप में',
    pageDescription:
      'YouTube व्याख्यान का लिंक चिपकाएँ और ऐसा माइंड मैप पाएँ जिसकी हर शाखा वीडियो के उसी क्षण पर लौटती है जहाँ से वह आई।',
    ogLocale: 'hi_IN',
    languageLabel: 'भाषा',
    navigationLabel: 'मुख्य नेविगेशन',
    menuLabel: 'मेन्यू खोलें',
    closeLabel: 'मेन्यू बंद करें',
    controlsLabel: 'प्रदर्शन',
    nav: ['कैसे काम करता है', 'विशेषताएँ', 'सीमाएँ'],
    login: 'लॉग इन',
    dashboard: 'डैशबोर्ड',
    getStarted: 'वर्कस्पेस खोलें',
    heroTitle: 'व्याख्यान को ऐसे मैप में बदलें जिसे जाँचा जा सके।',
    heroDescription:
      'YouTube लिंक चिपकाएँ या .srt / .vtt उपशीर्षक फ़ाइल अपलोड करें। yt-mindmap ट्रांसक्रिप्ट से मैप बनाता है और हर शाखा में उसका आधार वाक्य रखता है।',
    heroSecondary: 'नमूना मैप देखें',
    demoLabel: 'नमूना माइंड मैप: एक मूल विषय और समय-चिह्न वाली पाँच शाखाएँ',
    demo: {
      lecture: 'मशीन लर्निंग की मूल बातें',
      channel: 'Stanford Online',
      caption: 'वैलिडेशन सेट बताता है कि मॉडल उन डेटा पर कैसा व्यवहार करता है जो उसने पहले नहीं देखा।',
      time: '11:24 / 1:02:31',
      root: 'सुपरवाइज़्ड लर्निंग',
      nodes: ['परिभाषा', 'लेबल वाले उदाहरण', 'ट्रेन / वैलिडेशन विभाजन', 'ओवरफिटिंग', 'रेग्युलराइज़ेशन'],
      trust: 'हर शाखा ट्रांसक्रिप्ट का उद्धरण रखती है',
    },
    howTitle: 'तीन कदम, नोट्स की ज़रूरत नहीं।',
    howDescription: 'मैप सारांश से नहीं, ट्रांसक्रिप्ट से बनता है।',
    steps: [
      { title: 'व्याख्यान जोड़ें', description: 'YouTube लिंक चिपकाएँ या .srt या .vtt फ़ाइल अपलोड करें।' },
      { title: 'ट्रांसक्रिप्ट पढ़ें', description: 'ट्रांसक्रिप्ट छोटे हिस्सों में बँटकर थोड़ा-थोड़ा भेजी जाती है।' },
      { title: 'मैप जाँचें', description: 'हर शाखा में मूल उद्धरण रहता है; बिना उद्धरण वाली शाखाएँ हटा दी जाती हैं।' },
    ],
    featuresTitle: 'मैप वास्तव में क्या करता है।',
    features: [
      {
        title: 'हर शाखा अपना क्षण खोलती है',
        description: 'शाखा चुनें और वीडियो उसी सेकंड पर पहुँचता है।',
      },
      {
        title: 'दावे को मूल वाक्य चाहिए',
        description: 'शाखा तभी रहती है जब उसका उद्धरण ट्रांसक्रिप्ट में मिले।',
      },
      {
        title: 'मैप की भाषा अलग है',
        description: 'उपशीर्षक एक भाषा में पढ़ें और मैप दूसरी में देखें।',
      },
      {
        title: 'छिपाएँ, याद करें, फिर खोलें',
        description: 'शाखाएँ छिपाकर खुद को जाँचें; ऐप केवल याद की गई शाखाएँ गिनता है।',
      },
    ],
    limitsTitle: 'यह क्या नहीं करता।',
    limitsDescription: 'लिंक चिपकाने से पहले पढ़ने के लिए छोटी सूची।',
    limits: [
      'वीडियो में उपशीर्षक होना चाहिए। YouTube पर न हों तो मालिक वाक् पहचान चालू कर सकता है; यह डिफ़ॉल्ट रूप से बंद है।',
      'Gemini की कोटा सीमा है। कोटा खत्म होने पर स्थानीय एक्सट्रैक्टर चलता रहता है, पर शाखाएँ सरल होती हैं।',
      'कोई स्कोर, स्ट्रीक या रैंकिंग नहीं। स्व-जाँच केवल शाखाएँ गिनती है।',
    ],
    footerDescription: 'व्याख्यान के लिए माइंड मैप, समय-चिह्न और ट्रांसक्रिप्ट उद्धरण के साथ।',
    footerGroups: ['उत्पाद', 'खाता', 'कानूनी'],
    productLinks: ['कैसे काम करता है', 'विशेषताएँ', 'सीमाएँ'],
    accountLinks: ['लॉग इन', 'खाता बनाएँ', 'डैशबोर्ड'],
    legalLinks: ['गोपनीयता', 'शर्तें', 'संपर्क'],
    paletteLabel: 'रंग',
    palettes: ['सेज', 'स्लेट', 'टेराकोटा'],
    themeToDark: 'डार्क थीम पर जाएँ',
    themeToLight: 'लाइट थीम पर जाएँ',
    copyright: 'सर्वाधिकार सुरक्षित।',
  },
  pt: {
    pageTitle: 'yt-mindmap — Aulas do YouTube em mapas com marcações de tempo',
    pageDescription:
      'Cole o link de uma aula do YouTube e receba um mapa mental em que cada ramo volta ao momento do vídeo que o originou.',
    ogLocale: 'pt_BR',
    languageLabel: 'Idioma',
    navigationLabel: 'Navegação principal',
    menuLabel: 'Abrir menu',
    closeLabel: 'Fechar menu',
    controlsLabel: 'Exibição',
    nav: ['Como funciona', 'Recursos', 'Limites'],
    login: 'Entrar',
    dashboard: 'Painel',
    getStarted: 'Abrir espaço',
    heroTitle: 'Transforme uma aula em um mapa que você pode conferir.',
    heroDescription:
      'Cole um link do YouTube ou envie um arquivo .srt / .vtt. O yt-mindmap monta o mapa a partir da transcrição e cada ramo guarda a frase que o sustenta.',
    heroSecondary: 'Ver um mapa de exemplo',
    demoLabel: 'Mapa mental de exemplo: um tema raiz com cinco ramos com marcação de tempo',
    demo: {
      lecture: 'Fundamentos de machine learning',
      channel: 'Stanford Online',
      caption: 'O conjunto de validação mostra como o modelo se comporta com dados que nunca viu.',
      time: '11:24 / 1:02:31',
      root: 'Aprendizado supervisionado',
      nodes: ['Definição', 'Exemplos rotulados', 'Divisão treino / validação', 'Sobreajuste', 'Regularização'],
      trust: 'Cada ramo guarda sua citação da transcrição',
    },
    howTitle: 'Três passos, sem fazer anotações.',
    howDescription:
      'O mapa vem da transcrição, não de um resumo escrito por cima dela.',
    steps: [
      { title: 'Adicione uma aula', description: 'Cole um link do YouTube ou envie um arquivo .srt ou .vtt.' },
      { title: 'Leia a transcrição', description: 'A transcrição é dividida em trechos e enviada em lotes pequenos.' },
      { title: 'Confira o mapa', description: 'Cada ramo mantém uma citação literal; ramos sem citação são descartados.' },
    ],
    featuresTitle: 'O que o mapa faz de fato.',
    features: [
      {
        title: 'Cada ramo abre seu momento',
        description: 'Selecione um ramo e o vídeo salta para o segundo de onde ele veio.',
      },
      {
        title: 'Afirmações precisam de uma citação',
        description: 'Um ramo só fica se a citação aparecer na transcrição.',
      },
      {
        title: 'O idioma do mapa é separado',
        description: 'Leia as legendas em um idioma e o mapa em outro.',
      },
      {
        title: 'Oculte, lembre, reabra',
        description: 'Cubra ramos para se testar; o app conta apenas os que você lembrou.',
      },
    ],
    limitsTitle: 'O que ele não faz.',
    limitsDescription: 'Uma lista curta, para você saber antes de colar um link.',
    limits: [
      'O vídeo precisa de legendas. Se o YouTube não tiver, o proprietário pode ativar o reconhecimento de fala; ele vem desligado por padrão.',
      'O Gemini tem cota. Quando ela acaba, o extrator local continua, mas gera ramos mais simples.',
      'Não há pontuação, sequência nem ranking. O autoteste conta apenas ramos.',
    ],
    footerDescription: 'Um mapa mental para aulas, com marcações de tempo e citações da transcrição.',
    footerGroups: ['Produto', 'Conta', 'Jurídico'],
    productLinks: ['Como funciona', 'Recursos', 'Limites'],
    accountLinks: ['Entrar', 'Criar conta', 'Painel'],
    legalLinks: ['Privacidade', 'Termos', 'Contato'],
    paletteLabel: 'Paleta',
    palettes: ['Sálvia', 'Ardósia', 'Terracota'],
    themeToDark: 'Mudar para o tema escuro',
    themeToLight: 'Mudar para o tema claro',
    copyright: 'Todos os direitos reservados.',
  },
  ar: {
    pageTitle: 'yt-mindmap — محاضرات YouTube كخرائط ذهنية مرتبطة بالتوقيت',
    pageDescription:
      'الصق رابط محاضرة على YouTube واحصل على خريطة ذهنية يعود كل فرع فيها إلى اللحظة التي نشأ منها في الفيديو.',
    ogLocale: 'ar_SA',
    languageLabel: 'اللغة',
    navigationLabel: 'التنقل الرئيسي',
    menuLabel: 'افتح القائمة',
    closeLabel: 'أغلق القائمة',
    controlsLabel: 'العرض',
    nav: ['كيف يعمل', 'الميزات', 'الحدود'],
    login: 'تسجيل الدخول',
    dashboard: 'لوحة التحكم',
    getStarted: 'افتح مساحة العمل',
    heroTitle: 'حوّل المحاضرة إلى خريطة يمكن التحقق منها.',
    heroDescription:
      'الصق رابط YouTube أو ارفع ملف ترجمة srt أو vtt. يبني yt-mindmap الخريطة من النص، ويحتفظ كل فرع بالجملة التي تدعمه.',
    heroSecondary: 'شاهد خريطة نموذجية',
    demoLabel: 'خريطة ذهنية نموذجية: موضوع رئيسي وخمسة فروع مرتبطة بالتوقيت',
    demo: {
      lecture: 'أساسيات تعلّم الآلة',
      channel: 'Stanford Online',
      caption: 'تُظهر مجموعة التحقق كيف يتصرف النموذج مع بيانات لم يرها من قبل.',
      time: '11:24 / 1:02:31',
      root: 'التعلّم الخاضع للإشراف',
      nodes: ['التعريف', 'أمثلة مصنفة', 'تقسيم التدريب / التحقق', 'فرط التكيّف', 'التنظيم'],
      trust: 'كل فرع يحتفظ باقتباسه من النص',
    },
    howTitle: 'ثلاث خطوات، دون تدوين ملاحظات.',
    howDescription: 'تُبنى الخريطة من النص نفسه، لا من ملخص مكتوب فوقه.',
    steps: [
      { title: 'أضف محاضرة', description: 'الصق رابط YouTube أو ارفع ملف srt أو vtt.' },
      { title: 'اقرأ النص', description: 'يُقسَّم النص إلى مقاطع صغيرة ويُرسَل على دفعات.' },
      { title: 'راجع الخريطة', description: 'يحتفظ كل فرع باقتباس حرفي، وتُحذف الفروع التي لا اقتباس لها.' },
    ],
    featuresTitle: 'ما تفعله الخريطة فعلاً.',
    features: [
      {
        title: 'كل فرع يفتح لحظته',
        description: 'اختر فرعاً لينتقل الفيديو إلى الثانية التي جاء منها.',
      },
      {
        title: 'الادعاء يحتاج جملة مصدر',
        description: 'لا يبقى الفرع إلا إذا وُجد اقتباسه في النص.',
      },
      {
        title: 'لغة الخريطة منفصلة',
        description: 'اقرأ الترجمة بلغة واعرض الخريطة بلغة أخرى.',
      },
      {
        title: 'أخفِ، تذكّر، أعد الفتح',
        description: 'أخفِ الفروع لتختبر نفسك؛ يعدّ التطبيق الفروع التي تذكرتها فقط.',
      },
    ],
    limitsTitle: 'ما لا تفعله.',
    limitsDescription: 'قائمة قصيرة لتعرفها قبل لصق الرابط.',
    limits: [
      'يحتاج الفيديو إلى ترجمة. إن لم توجد على YouTube، يمكن للمالك تفعيل التعرّف على الكلام، وهو معطّل افتراضياً.',
      'لـ Gemini حصة استخدام. عند نفادها يستمر المستخرج المحلي لكنه ينتج فروعاً أبسط.',
      'لا توجد نقاط ولا سلاسل أيام ولا ترتيب. المراجعة الذاتية تعدّ الفروع فقط.',
    ],
    footerDescription: 'خريطة ذهنية للمحاضرات، مع توقيت واقتباسات من النص.',
    footerGroups: ['المنتج', 'الحساب', 'قانوني'],
    productLinks: ['كيف يعمل', 'الميزات', 'الحدود'],
    accountLinks: ['تسجيل الدخول', 'إنشاء حساب', 'لوحة التحكم'],
    legalLinks: ['الخصوصية', 'الشروط', 'التواصل'],
    paletteLabel: 'الألوان',
    palettes: ['أخضر مريمي', 'رمادي أردوازي', 'طيني'],
    themeToDark: 'التبديل إلى الوضع الداكن',
    themeToLight: 'التبديل إلى الوضع الفاتح',
    copyright: 'جميع الحقوق محفوظة.',
  },
  de: {
    pageTitle: 'yt-mindmap — YouTube-Vorlesungen als Mindmaps mit Zeitmarken',
    pageDescription:
      'Füge einen YouTube-Vorlesungslink ein und erhalte eine Mindmap, deren Zweige zum jeweiligen Moment im Video zurückführen.',
    ogLocale: 'de_DE',
    languageLabel: 'Sprache',
    navigationLabel: 'Hauptnavigation',
    menuLabel: 'Menü öffnen',
    closeLabel: 'Menü schließen',
    controlsLabel: 'Darstellung',
    nav: ['So funktioniert’s', 'Funktionen', 'Grenzen'],
    login: 'Anmelden',
    dashboard: 'Dashboard',
    getStarted: 'Arbeitsbereich öffnen',
    heroTitle: 'Mach aus einer Vorlesung eine Karte, die du prüfen kannst.',
    heroDescription:
      'Füge einen YouTube-Link ein oder lade eine .srt- oder .vtt-Datei hoch. yt-mindmap baut die Karte aus dem Transkript, und jeder Zweig behält den Satz, der ihn stützt.',
    heroSecondary: 'Beispielkarte ansehen',
    demoLabel: 'Beispiel-Mindmap: ein Hauptthema mit fünf zeitmarkierten Zweigen',
    demo: {
      lecture: 'Grundlagen des maschinellen Lernens',
      channel: 'Stanford Online',
      caption: 'Das Validierungsset zeigt, wie sich das Modell bei Daten verhält, die es nie gesehen hat.',
      time: '11:24 / 1:02:31',
      root: 'Überwachtes Lernen',
      nodes: ['Definition', 'Beschriftete Beispiele', 'Trainings-/Validierungssplit', 'Überanpassung', 'Regularisierung'],
      trust: 'Jeder Zweig behält sein Zitat aus dem Transkript',
    },
    howTitle: 'Drei Schritte, keine Notizen.',
    howDescription:
      'Die Karte entsteht aus dem Transkript, nicht aus einer darüber geschriebenen Zusammenfassung.',
    steps: [
      { title: 'Vorlesung hinzufügen', description: 'YouTube-Link einfügen oder eine .srt- oder .vtt-Datei hochladen.' },
      { title: 'Transkript lesen', description: 'Das Transkript wird in kleine Abschnitte geteilt und in kleinen Paketen gesendet.' },
      { title: 'Karte prüfen', description: 'Jeder Zweig behält ein wörtliches Zitat; Zweige ohne Zitat werden entfernt.' },
    ],
    featuresTitle: 'Was die Karte wirklich tut.',
    features: [
      {
        title: 'Jeder Zweig öffnet seinen Moment',
        description: 'Wähle einen Zweig, und das Video springt zu der Sekunde, aus der er stammt.',
      },
      {
        title: 'Aussagen brauchen einen Belegsatz',
        description: 'Ein Zweig bleibt nur, wenn sein Zitat im Transkript vorkommt.',
      },
      {
        title: 'Die Kartensprache ist getrennt',
        description: 'Lies die Untertitel in einer Sprache und die Karte in einer anderen.',
      },
      {
        title: 'Verdecken, erinnern, wieder öffnen',
        description: 'Decke Zweige ab, um dich zu testen; die App zählt nur die erinnerten.',
      },
    ],
    limitsTitle: 'Was sie nicht tut.',
    limitsDescription: 'Eine kurze Liste, bevor du einen Link einfügst.',
    limits: [
      'Das Video braucht Untertitel. Gibt es keine auf YouTube, kann der Eigentümer Spracherkennung aktivieren; sie ist standardmäßig aus.',
      'Gemini hat ein Kontingent. Ist es erschöpft, arbeitet der lokale Extraktor weiter, erzeugt aber einfachere Zweige.',
      'Es gibt keine Punkte, Serien oder Ranglisten. Der Selbsttest zählt nur Zweige.',
    ],
    footerDescription: 'Eine Mindmap für Vorlesungen, mit Zeitmarken und Zitaten aus dem Transkript.',
    footerGroups: ['Produkt', 'Konto', 'Rechtliches'],
    productLinks: ['So funktioniert’s', 'Funktionen', 'Grenzen'],
    accountLinks: ['Anmelden', 'Konto erstellen', 'Dashboard'],
    legalLinks: ['Datenschutz', 'Nutzungsbedingungen', 'Kontakt'],
    paletteLabel: 'Farbpalette',
    palettes: ['Salbei', 'Schiefer', 'Terrakotta'],
    themeToDark: 'Zum dunklen Design wechseln',
    themeToLight: 'Zum hellen Design wechseln',
    copyright: 'Alle Rechte vorbehalten.',
  },
  th: {
    pageTitle: 'yt-mindmap — บทเรียน YouTube เป็นแผนผังความคิดพร้อมเวลา',
    pageDescription:
      'วางลิงก์บทเรียน YouTube แล้วรับแผนผังความคิดที่ทุกกิ่งกลับไปยังช่วงเวลาที่มาของมันในวิดีโอ',
    ogLocale: 'th_TH',
    languageLabel: 'ภาษา',
    navigationLabel: 'เมนูหลัก',
    menuLabel: 'เปิดเมนู',
    closeLabel: 'ปิดเมนู',
    controlsLabel: 'การแสดงผล',
    nav: ['วิธีใช้งาน', 'ฟีเจอร์', 'ข้อจำกัด'],
    login: 'เข้าสู่ระบบ',
    dashboard: 'แดชบอร์ด',
    getStarted: 'เปิดพื้นที่ทำงาน',
    heroTitle: 'เปลี่ยนบทเรียนให้เป็นแผนผังที่ตรวจสอบได้',
    heroDescription:
      'วางลิงก์ YouTube หรืออัปโหลดไฟล์คำบรรยาย .srt / .vtt yt-mindmap สร้างแผนผังจากคำบรรยาย และทุกกิ่งเก็บประโยคที่รองรับมัน',
    heroSecondary: 'ดูแผนผังตัวอย่าง',
    demoLabel: 'แผนผังตัวอย่าง: หัวข้อหลักและห้ากิ่งพร้อมเวลา',
    demo: {
      lecture: 'พื้นฐานแมชชีนเลิร์นนิง',
      channel: 'Stanford Online',
      caption: 'ชุดตรวจสอบบอกว่าโมเดลทำงานอย่างไรกับข้อมูลที่มันไม่เคยเห็น',
      time: '11:24 / 1:02:31',
      root: 'การเรียนรู้แบบมีผู้สอน',
      nodes: ['คำจำกัดความ', 'ตัวอย่างที่มีป้ายกำกับ', 'แบ่งชุดฝึก / ตรวจสอบ', 'โอเวอร์ฟิต', 'การทำให้เป็นปกติ'],
      trust: 'ทุกกิ่งเก็บข้อความอ้างอิงจากคำบรรยาย',
    },
    howTitle: 'สามขั้นตอน ไม่ต้องจด',
    howDescription: 'แผนผังสร้างจากคำบรรยาย ไม่ใช่จากบทสรุปที่เขียนทับลงไป',
    steps: [
      { title: 'เพิ่มบทเรียน', description: 'วางลิงก์ YouTube หรืออัปโหลดไฟล์ .srt หรือ .vtt' },
      { title: 'อ่านคำบรรยาย', description: 'คำบรรยายถูกแบ่งเป็นท่อนเล็ก ๆ และส่งเป็นชุด' },
      { title: 'ตรวจแผนผัง', description: 'ทุกกิ่งเก็บข้อความอ้างอิงตามจริง กิ่งที่ไม่มีข้อความอ้างอิงจะถูกตัดออก' },
    ],
    featuresTitle: 'แผนผังทำอะไรได้จริง',
    features: [
      {
        title: 'ทุกกิ่งเปิดช่วงเวลาของมัน',
        description: 'เลือกกิ่งแล้ววิดีโอจะกระโดดไปยังวินาทีที่มันมาจาก',
      },
      {
        title: 'ข้อกล่าวอ้างต้องมีประโยครองรับ',
        description: 'กิ่งจะอยู่ก็ต่อเมื่อพบข้อความอ้างอิงในคำบรรยาย',
      },
      {
        title: 'ภาษาแผนผังแยกจากคำบรรยาย',
        description: 'อ่านคำบรรยายภาษาหนึ่งและดูแผนผังอีกภาษาหนึ่ง',
      },
      {
        title: 'ซ่อน จำ แล้วเปิดใหม่',
        description: 'ซ่อนกิ่งเพื่อทดสอบตัวเอง แอปนับเฉพาะกิ่งที่คุณจำได้',
      },
    ],
    limitsTitle: 'สิ่งที่มันไม่ทำ',
    limitsDescription: 'รายการสั้น ๆ ก่อนคุณวางลิงก์',
    limits: [
      'วิดีโอต้องมีคำบรรยาย ถ้า YouTube ไม่มี เจ้าของโปรเจกต์เปิดการรู้จำเสียงได้ ซึ่งปิดไว้โดยค่าเริ่มต้น',
      'Gemini มีโควตา เมื่อใช้หมด ตัวสกัดในเครื่องยังทำงานได้ แต่กิ่งจะเรียบง่ายกว่า',
      'ไม่มีคะแนน สตรีค หรืออันดับ การตรวจตัวเองนับเฉพาะจำนวนกิ่ง',
    ],
    footerDescription: 'แผนผังความคิดสำหรับบทเรียน พร้อมเวลาและข้อความอ้างอิงจากคำบรรยาย',
    footerGroups: ['ผลิตภัณฑ์', 'บัญชี', 'กฎหมาย'],
    productLinks: ['วิธีใช้งาน', 'ฟีเจอร์', 'ข้อจำกัด'],
    accountLinks: ['เข้าสู่ระบบ', 'สร้างบัญชี', 'แดชบอร์ด'],
    legalLinks: ['ความเป็นส่วนตัว', 'ข้อกำหนด', 'ติดต่อ'],
    paletteLabel: 'ชุดสี',
    palettes: ['เขียวเสจ', 'เทาสเลต', 'ดินเผา'],
    themeToDark: 'เปลี่ยนเป็นธีมมืด',
    themeToLight: 'เปลี่ยนเป็นธีมสว่าง',
    copyright: 'สงวนลิขสิทธิ์',
  },
}
