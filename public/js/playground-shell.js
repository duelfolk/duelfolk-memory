/* Memory Playground shell — self-contained 6-locale DICT, lobby selection & directory filter */
(function () {
  'use strict';

  var DICT = {
    en: {
      nav_play: "Play now",
      home_h1_a: "Sharp memory.",
      home_h1_b: "Sweet victories.",
      home_sub: "Seven bright memory games with real-time friend rooms, rated 1v1 duels and a shared 9-stage Daily Mix. Train recall, spot patterns and climb the ladder.",
      hero_badge: "7 memory games · Free in your browser",
      play_featured: "Play Sequence Memory",
      daily_cta: "Start Daily Mix",
      trust_1: "Free forever",
      trust_2: "No download or sign-up",
      trust_3: "Phone, tablet & desktop",
      point_1: "7 distinct memory challenges",
      point_2: "6-character friend room codes",
      point_3: "One shared 9-stage Daily Mix",
      free_noreg: "Free · No signup",
      rail_h2: "Seven ways to stretch your memory",
      rail_sub: "Open a lobby to choose solo practice, friend rooms, ranked duels, Pass & Play or AI Master.",
      open_lobby: "Open lobby →",
      step1_t: "Pick a memory game",
      step1_b: "Sequences, digit spans, hidden numbers, emojis, colors, words or card pairs.",
      step2_t: "Memorize, then recall",
      step2_b: "Study the flash, hold it in working memory and answer before the clock runs out.",
      step3_t: "Duel & climb Elo",
      step3_b: "Play solo at your pace, invite friends with a code, or climb six tiers to Master.",
      hub_h2: "Daily rituals & your record",
      hub_sub: "Three real Memory hubs — shared daily board, live Elo leaderboard and personal stats.",
      hub_daily_t: "Daily Mix",
      hub_daily_b: "Three memory games, three stages each. Nine rounds on one shared daily board.",
      hub_rank_t: "Leaderboard",
      hub_rank_b: "See who tops the memory ladder. Live ratings from rated 1v1 duels.",
      hub_stats_t: "Your Stats",
      hub_stats_b: "Track your rating, win rate and performance across the memory games.",
      open_hub: "Open →",
      daily_tiles_h: "Today’s queue lights up here",
      daily_tiles_sub: "The three games in today’s Daily Mix glow in yellow. Tap any game to practice freely.",
      hub_lb_h: "Memory ladder",
      dir_title: "Find your memory game",
      dir_sub: "Every cover opens that game’s mode lobby — all seven games are live and free.",
      filter_all: "All games",
      filter_grids: "Grids & positions",
      filter_words: "Digits & words",
      filter_match: "Recognition & pairs",
      search_ph: "Search memory games… (e.g. chimp, color, 记忆)",
      empty_t: "No memory games matched",
      empty_p: "Try another keyword or reset the filters to see all 7 games.",
      reset_filters: "Reset filters",
      other_cat_t: "In the mood for something else?",
      games_unit: "games",
      lobby_eyebrow: "Memory Playground · Free to play",
      quick_play: "Quick play",
      all_modes: "All modes below",
      lobby_float_a: "Solo, friend & 1v1 modes",
      choose_duel: "Choose your mode",
      choose_duel_sub: "Tap a card to play that mode right away.",
      start_cta: "Start game",
      chip_solo: "Endless levels · Your pace",
      chip_friend: "Invite code · Friendly 5 rounds",
      chip_ranked: "Rated 1v1 · Elo on the line",
      chip_pass: "One device · Two players",
      chip_master: "AI room · Easy to hard",
      chip_daily: "9 stages · Shared daily board",
      search_aria: "Search memory games",
      random_aria: "Open a random memory game",
      tile_sub: "Memory Playground"
    },
    zh: {
      nav_play: "立即开玩",
      home_h1_a: "记忆闪光。",
      home_h1_b: "甜美获胜。",
      home_sub: "七款明快的记忆游戏：好友实时房码对战、积分排位赛与全球同题的 9 关每日混合挑战。锻炼工作记忆，冲上记忆天梯。",
      hero_badge: "7 款记忆游戏 · 浏览器免费畅玩",
      play_featured: "开玩顺序记忆",
      daily_cta: "开始每日混合",
      trust_1: "永久免费",
      trust_2: "无需下载注册",
      trust_3: "手机平板电脑都能玩",
      point_1: "7 种不同的记忆挑战",
      point_2: "6 位好友房码邀请",
      point_3: "全球同题 9 关每日混合",
      free_noreg: "免费 · 免注册",
      rail_h2: "七种方式拉伸记忆力",
      rail_sub: "进入大厅任选单人练习、好友房、排位赛、同屏轮流或 AI 大师模式。",
      open_lobby: "进入大厅 →",
      step1_t: "挑一款记忆游戏",
      step1_b: "顺序点亮、数字广度、黑猩猩测试、表情辨识、颜色记忆、词语回忆或翻牌配对。",
      step2_t: "先记住，再回忆",
      step2_b: "看清闪烁与出现的瞬间，把工作记忆牢牢留住，在时限内准确作答。",
      step3_t: "对战冲上天梯",
      step3_b: "按自己节奏练 solo，或用房码邀好友，赢排位冲上大师段位。",
      hub_h2: "每日仪式与你的战绩",
      hub_sub: "三个真实可用的记忆专区：每日混合、实时天梯榜与个人数据。",
      hub_daily_t: "每日混合",
      hub_daily_b: "每天三款记忆游戏、每款三关，全球玩家同一套题面。",
      hub_rank_t: "排行榜",
      hub_rank_b: "查看天梯顶端的高手，来自真实积分对局的 Elo 排名。",
      hub_stats_t: "我的数据",
      hub_stats_b: "追踪你的 Elo 积分、胜率与在各款记忆游戏中的表现。",
      open_hub: "打开 →",
      daily_tiles_h: "今日三题在这里点亮",
      daily_tiles_sub: "今天 Daily Mix 包含的游戏会亮起黄框；点任意游戏都可随时自由练习。",
      hub_lb_h: "记忆天梯",
      dir_title: "找到你的记忆游戏",
      dir_sub: "每张封面都通往对应游戏大厅——七款游戏全部正式上线、完全免费。",
      filter_all: "全部游戏",
      filter_grids: "棋盘与位置",
      filter_words: "数字与词语",
      filter_match: "辨识与配对",
      search_ph: "搜索记忆游戏…（如 颜色、数字、chimp）",
      empty_t: "没有找到匹配的记忆游戏",
      empty_p: "换个关键词试试，或重置筛选查看全部 7 款游戏。",
      reset_filters: "重置筛选",
      other_cat_t: "想换个口味？",
      games_unit: "款游戏",
      lobby_eyebrow: "记忆游乐场 · 免费畅玩",
      quick_play: "快速开玩",
      all_modes: "全部模式",
      lobby_float_a: "单人 · 好友 · 1v1 模式",
      choose_duel: "选择游戏模式",
      choose_duel_sub: "点击卡片立即开始该模式游戏。",
      start_cta: "开始游戏",
      chip_solo: "无尽关卡 · 自由节奏",
      chip_friend: "邀请码 · 五回合友谊赛",
      chip_ranked: "积分 1v1 · 决一高下",
      chip_pass: "同一设备 · 两人轮流",
      chip_master: "AI 房间 · 三档难度",
      chip_daily: "9 个关卡 · 全球同题",
      search_aria: "搜索记忆游戏",
      random_aria: "随机打开一款记忆游戏",
      tile_sub: "记忆游乐场"
    },
    ja: {
      nav_play: "今すぐプレイ",
      home_h1_a: "記憶を磨こう。",
      home_h1_b: "スイートに勝つ。",
      home_sub: "7つの鮮やかな記憶ゲーム。友達ルーム、レーティング対戦、全員共通の9ステージ Daily Mix でワーキングメモリを鍛えよう。",
      hero_badge: "7つの記憶ゲーム · ブラウザで無料",
      play_featured: "シーケンスで遊ぶ",
      daily_cta: "Daily Mixを始める",
      trust_1: "ずっと無料",
      trust_2: "ダウンロード不要",
      trust_3: "スマホ・タブレット・PC対応",
      point_1: "7種類の記憶トレーニング",
      point_2: "6文字コードの友達部屋",
      point_3: "共通問題の9ステージ",
      free_noreg: "無料 · 登録不要",
      rail_h2: "記憶力を伸ばす7つの扉",
      rail_sub: "ロビーでソロ・フレンド・ランク・交代プレイ・AIマスターを選べます。",
      open_lobby: "ロビーを開く →",
      step1_t: "ゲームを選ぶ",
      step1_b: "順番・数字・黒猩猩テスト・絵文字・色・単語・神経衰弱。",
      step2_t: "見て、覚えて、答える",
      step2_b: "光や言葉を瞬時に記憶し、制限時間内に正確に再現しよう。",
      step3_t: "対戦して昇格",
      step3_b: "自分のペースで練習も、コードで友達を呼んでもOK。Eloで頂点へ。",
      hub_h2: "毎日の習慣とあなたの記録",
      hub_sub: "3つの実用ハブ：デイリーミックス・ランキング・個人スタッツ。",
      hub_daily_t: "Daily Mix",
      hub_daily_b: "3ゲーム×3ステージ。みんな同じ今日の9ラウンドに挑戦。",
      hub_rank_t: "ランキング",
      hub_rank_b: "レーティング対戦の Elo で競うリアルタイム順位表。",
      hub_stats_t: "マイスタッツ",
      hub_stats_b: "レーティング・勝率・ゲーム別の成績を確認しよう。",
      open_hub: "開く →",
      daily_tiles_h: "今日の3ゲームが光ります",
      daily_tiles_sub: "今日の Daily Mix 対象は黄色にハイライト。どのゲームもいつでも練習できます。",
      hub_lb_h: "メモリーラダー",
      dir_title: "お気に入りの記憶ゲームを探す",
      dir_sub: "カバーをタップするとモード選択ロビーへ。全7ゲーム公開中・無料。",
      filter_all: "すべて",
      filter_grids: "グリッド・位置",
      filter_words: "数字・言葉",
      filter_match: "認識・ペア",
      search_ph: "記憶ゲームを検索…",
      empty_t: "一致するゲームがありません",
      empty_p: "別の言葉を試すか、フィルターをリセットしてください。",
      reset_filters: "リセット",
      other_cat_t: "ほかのジャンルも気になる？",
      games_unit: "ゲーム",
      lobby_eyebrow: "Memory Playground · 無料プレイ",
      quick_play: "クイックプレイ",
      all_modes: "モード一覧",
      lobby_float_a: "ソロ・フレンド・1v1対応",
      choose_duel: "モードを選ぼう",
      choose_duel_sub: "カードをタップするとすぐにゲームが始まります。",
      start_cta: "ゲーム開始",
      chip_solo: "無限レベル · マイペース",
      chip_friend: "コード招待 · 5ラウンド",
      chip_ranked: "レート戦 1v1 · Elo変動",
      chip_pass: "1台で交代 · 2人プレイ",
      chip_master: "AIルーム · 3段階",
      chip_daily: "9ステージ · 共通問題",
      search_aria: "ゲームを検索",
      random_aria: "ランダムなゲームを開く",
      tile_sub: "Memory Playground"
    },
    es: {
      nav_play: "Jugar ahora",
      home_h1_a: "Memoria ágil.",
      home_h1_b: "Dulces victorias.",
      home_sub: "Siete juegos de memoria brillantes con salas de amigos, duelos clasificatorios 1v1 y un Daily Mix compartido de 9 rondas.",
      hero_badge: "7 juegos de memoria · Gratis en tu navegador",
      play_featured: "Jugar a Secuencia",
      daily_cta: "Empezar Daily Mix",
      trust_1: "Siempre gratis",
      trust_2: "Sin descargas ni registro",
      trust_3: "Móvil, tablet y PC",
      point_1: "7 retos de memoria únicos",
      point_2: "Códigos de sala de 6 letras",
      point_3: "Daily Mix de 9 fases común",
      free_noreg: "Gratis · Sin registro",
      rail_h2: "Siete formas de estirar tu memoria",
      rail_sub: "Cada lobby ofrece práctica solitario, sala con amigos, ranked, pase y juega o IA Maestra.",
      open_lobby: "Abrir lobby →",
      step1_t: "Elige tu juego",
      step1_b: "Secuencias, dígitos, test del chimpancé, emojis, colores, palabras o parejas.",
      step2_t: "Mira, guarda y responde",
      step2_b: "Retén el patrón en la memoria de trabajo y acierta antes de que acabe el tiempo.",
      step3_t: "Compite y sube Elo",
      step3_b: "Practica a tu ritmo, invita amigos con código o escala las seis ligas hasta Maestro.",
      hub_h2: "Rituales diarios y tu récord",
      hub_sub: "Tres zonas reales: tablero diario compartido, clasificación Elo y tus estadísticas.",
      hub_daily_t: "Daily Mix",
      hub_daily_b: "Tres juegos de memoria, tres fases cada uno. Nueve rondas iguales para todos.",
      hub_rank_t: "Clasificación",
      hub_rank_b: "Quién manda en la escalera de memoria: Elo real de duelos 1v1.",
      hub_stats_t: "Tus estadísticas",
      hub_stats_b: "Sigue tu puntuación, porcentaje de victorias y progreso por juego.",
      open_hub: "Abrir →",
      daily_tiles_h: "La cola de hoy brilla aquí",
      daily_tiles_sub: "Los tres juegos del Daily Mix de hoy se iluminan en amarillo. Toca cualquiera para practicar.",
      hub_lb_h: "Escalera de memoria",
      dir_title: "Encuentra tu juego de memoria",
      dir_sub: "Cada portada abre su lobby de modos: los siete juegos están activos y son gratis.",
      filter_all: "Todos",
      filter_grids: "Cuadrículas y posición",
      filter_words: "Dígitos y palabras",
      filter_match: "Reconocimiento y pares",
      search_ph: "Buscar juegos de memoria…",
      empty_t: "Sin resultados",
      empty_p: "Prueba otra palabra o restablece los filtros para ver los 7 juegos.",
      reset_filters: "Restablecer filtros",
      other_cat_t: "¿Ganas de otra cosa?",
      games_unit: "juegos",
      lobby_eyebrow: "Memory Playground · Gratis",
      quick_play: "Partida rápida",
      all_modes: "Todos los modos",
      lobby_float_a: "Modos solo, amigos y 1v1",
      choose_duel: "Elige tu modo",
      choose_duel_sub: "Toca una tarjeta para jugar ese modo al instante.",
      start_cta: "Jugar",
      chip_solo: "Niveles sin fin · A tu ritmo",
      chip_friend: "Código · 5 rondas amistosas",
      chip_ranked: "1v1 clasificatorio · Elo",
      chip_pass: "Un móvil · Dos jugadores",
      chip_master: "Sala IA · 3 dificultades",
      chip_daily: "9 fases · Tablero común",
      search_aria: "Buscar juegos de memoria",
      random_aria: "Abrir un juego de memoria al azar",
      tile_sub: "Memory Playground"
    },
    fr: {
      nav_play: "Jouer",
      home_h1_a: "Mémoire vive.",
      home_h1_b: "Victoires sucrées.",
      home_sub: "Sept jeux de mémoire lumineux avec salles d’amis, duels classés 1v1 et un Daily Mix partagé de 9 manches. Entraînez votre mémoire de travail.",
      hero_badge: "7 jeux de mémoire · Gratuit au navigateur",
      play_featured: "Jouer à Sequence",
      daily_cta: "Lancer le Daily Mix",
      trust_1: "Gratuit pour toujours",
      trust_2: "Sans téléchargement",
      trust_3: "Téléphone, tablette et PC",
      point_1: "7 défis de mémoire variés",
      point_2: "Codes salon à 6 caractères",
      point_3: "Daily Mix commun de 9 étapes",
      free_noreg: "Gratuit · Sans compte",
      rail_h2: "Sept façons de muscler la mémoire",
      rail_sub: "Chaque lobby propose solo, salon entre amis, classé, tour à tour ou IA Maître.",
      open_lobby: "Ouvrir le lobby →",
      step1_t: "Choisissez un jeu",
      step1_b: "Séquences, chiffres, test du chimpanzé, emojis, couleurs, mots ou paires de cartes.",
      step2_t: "Observez puis restituez",
      step2_b: "Retenez la séquence en mémoire de travail et répondez juste avant la fin du temps.",
      step3_t: "Duelliste et Elo",
      step3_b: "Entraînez-vous seul, invitez un ami par code ou grimpez six rangs jusqu’à Master.",
      hub_h2: "Rituels du jour & vos records",
      hub_sub: "Trois espaces réels : plateau quotidien partagé, classement Elo et vos statistiques.",
      hub_daily_t: "Daily Mix",
      hub_daily_b: "Trois jeux de mémoire, trois étapes chacun. Neuf manches identiques pour tous.",
      hub_rank_t: "Classement",
      hub_rank_b: "Les meilleurs de l’échelle mémoire, en Elo issu des duels classés.",
      hub_stats_t: "Vos statistiques",
      hub_stats_b: "Suivez votre cote, votre taux de victoire et vos progrès par jeu.",
      open_hub: "Ouvrir →",
      daily_tiles_h: "La sélection du jour s’allume ici",
      daily_tiles_sub: "Les trois jeux du Daily Mix du jour brillent en jaune. Touchez un jeu pour vous entraîner librement.",
      hub_lb_h: "Échelle mémoire",
      dir_title: "Trouvez votre jeu de mémoire",
      dir_sub: "Chaque couverture ouvre le lobby des modes — sept jeux en ligne et gratuits.",
      filter_all: "Tous",
      filter_grids: "Grilles et positions",
      filter_words: "Chiffres et mots",
      filter_match: "Reconnaissance et paires",
      search_ph: "Rechercher un jeu de mémoire…",
      empty_t: "Aucun jeu trouvé",
      empty_p: "Essayez un autre mot ou réinitialisez les filtres pour voir les 7 jeux.",
      reset_filters: "Réinitialiser",
      other_cat_t: "Envie d’autre chose ?",
      games_unit: "jeux",
      lobby_eyebrow: "Memory Playground · Gratuit",
      quick_play: "Partie rapide",
      all_modes: "Tous les modes",
      lobby_float_a: "Modes solo, amis et 1v1",
      choose_duel: "Choisissez votre mode",
      choose_duel_sub: "Touchez une carte pour lancer immédiatement ce mode.",
      start_cta: "Lancer la partie",
      chip_solo: "Niveaux sans fin · Libre",
      chip_friend: "Code salon · 5 manches",
      chip_ranked: "Classé 1v1 · Elo en jeu",
      chip_pass: "Un appareil · Deux joueurs",
      chip_master: "Salon IA · 3 niveaux",
      chip_daily: "9 étapes · Plateau commun",
      search_aria: "Rechercher des jeux de mémoire",
      random_aria: "Ouvrir un jeu de mémoire au hasard",
      tile_sub: "Memory Playground"
    },
    de: {
      nav_play: "Jetzt spielen",
      home_h1_a: "Scharfes Gedächtnis.",
      home_h1_b: "Süße Siege.",
      home_sub: "Sieben bunte Gedächtnisspiele mit Freundesräumen, Wertungsduellen und einem gemeinsamen 9-Stufen-Daily-Mix. Trainiere dein Arbeitsgedächtnis.",
      hero_badge: "7 Gedächtnisspiele · Kostenlos im Browser",
      play_featured: "Sequenz spielen",
      daily_cta: "Daily Mix starten",
      trust_1: "Für immer gratis",
      trust_2: "Kein Download & Login",
      trust_3: "Handy, Tablet & PC",
      point_1: "7 unterschiedliche Gedächtnis-Tests",
      point_2: "6-stellige Freundesraum-Codes",
      point_3: "Ein gemeinsamer 9-Stufen-Mix",
      free_noreg: "Gratis · Ohne Anmeldung",
      rail_h2: "Sieben Wege zum Gedächtnis-Workout",
      rail_sub: "In jeder Lobby warten Solo-Training, Freundesraum, Ranked, Pass & Play und KI-Meister.",
      open_lobby: "Lobby öffnen →",
      step1_t: "Spiel aussuchen",
      step1_b: "Sequenzen, Zahlenreihen, Schimpansen-Test, Emojis, Farben, Wörter oder Paare.",
      step2_t: "Merken und abrufen",
      step2_b: "Blitz merken, im Arbeitsgedächtnis halten und rechtzeitig richtig antworten.",
      step3_t: "Duellieren & aufsteigen",
      step3_b: "Im eigenen Tempo üben, Freunde per Code einladen oder sechs Stufen bis Master klettern.",
      hub_h2: "Tagesrituale & deine Bilanz",
      hub_sub: "Drei echte Bereiche: gemeinsames Tagesboard, Elo-Rangliste und deine Statistiken.",
      hub_daily_t: "Daily Mix",
      hub_daily_b: "Drei Gedächtnisspiele, je drei Stufen. Neun Runden, für alle identisch.",
      hub_rank_t: "Rangliste",
      hub_rank_b: "Wer führt die Gedächtnis-Leiter an? Live-Elo aus gewerteten 1v1-Duellen.",
      hub_stats_t: "Deine Statistiken",
      hub_stats_b: "Behalte Elo-Wertung, Siegquote und Form in allen Spielen im Blick.",
      open_hub: "Öffnen →",
      daily_tiles_h: "Heutige Auswahl leuchtet hier",
      daily_tiles_sub: "Die drei Spiele des heutigen Daily Mix glühen gelb. Tippe auf ein Spiel zum freien Üben.",
      hub_lb_h: "Gedächtnis-Leiter",
      dir_title: "Finde dein Gedächtnisspiel",
      dir_sub: "Jedes Cover öffnet die Modus-Lobby — alle sieben Spiele sind live und gratis.",
      filter_all: "Alle Spiele",
      filter_grids: "Gitter & Positionen",
      filter_words: "Ziffern & Wörter",
      filter_match: "Erkennen & Paare",
      search_ph: "Gedächtnisspiele suchen…",
      empty_t: "Keine Spiele gefunden",
      empty_p: "Versuche ein anderes Stichwort oder setze die Filter zurück.",
      reset_filters: "Filter zurücksetzen",
      other_cat_t: "Lust auf etwas anderes?",
      games_unit: "Spiele",
      lobby_eyebrow: "Memory Playground · Gratis",
      quick_play: "Schnellstart",
      all_modes: "Alle Modi",
      lobby_float_a: "Solo-, Freundes- & 1v1-Modi",
      choose_duel: "Wähle deinen Modus",
      choose_duel_sub: "Tippe auf eine Karte, um den Modus sofort zu spielen.",
      start_cta: "Spiel starten",
      chip_solo: "Endlose Level · Eigenes Tempo",
      chip_friend: "Code-Einladung · 5 Runden",
      chip_ranked: "Gewertetes 1v1 · Elo",
      chip_pass: "Ein Gerät · Zwei Spieler",
      chip_master: "KI-Raum · 3 Stufen",
      chip_daily: "9 Stufen · Gemeinsames Board",
      search_aria: "Gedächtnisspiele suchen",
      random_aria: "Zufälliges Gedächtnisspiel öffnen",
      tile_sub: "Memory Playground"
    }
  };
  var SLUGS = ['sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost', 'color-recall', 'word-recall', 'card-match'];
  var lastLang = '';
  var lastThemeFix = 0;

  function normLang(l) {
    l = String(l || '').toLowerCase().trim();
    if (l.indexOf('zh') === 0) return 'zh';
    var base = l.split('-')[0];
    return DICT[base] ? base : 'en';
  }

  function curLang() {
    var l = '';
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q) return normLang(q);
    } catch (e) {}
    var m = /^\/(zh-hant|zh|ja|es|fr|de)(?:\/|$)/i.exec(location.pathname || '');
    if (m) return normLang(m[1]);
    try {
      if (window.i18n && window.i18n.getLang) l = window.i18n.getLang();
    } catch (e) {}
    if (!l) l = document.documentElement.getAttribute('lang') || '';
    return normLang(l);
  }

  function t(key) {
    var d = DICT[curLang()] || DICT.en;
    return d[key] || DICT.en[key] || key;
  }

  function applyPgDict() {
    var nodes = document.querySelectorAll('[data-pg-text]');
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-pg-text');
      if (k) nodes[i].textContent = t(k);
    }
    var phs = document.querySelectorAll('[data-pg-ph]');
    for (var j = 0; j < phs.length; j++) {
      var pk = phs[j].getAttribute('data-pg-ph');
      if (pk) phs[j].setAttribute('placeholder', t(pk));
    }
    var sBtn = document.querySelector('.js-focus-search');
    if (sBtn) {
      sBtn.setAttribute('aria-label', t('search_aria'));
      sBtn.setAttribute('title', t('search_aria'));
    }
    var rBtn = document.querySelector('.js-random');
    if (rBtn) {
      rBtn.setAttribute('aria-label', t('random_aria'));
      rBtn.setAttribute('title', t('random_aria'));
    }
  }

  function keepLightTheme() {
    if (!document.body || !document.body.classList.contains('pg-shell')) return;
    if (document.documentElement.hasAttribute('data-theme')) {
      document.documentElement.removeAttribute('data-theme');
    }
  }

  var selectedCard = null;

  function syncStartBar() {
    var startBtn = document.getElementById('pgLobbyStartBtn');
    if (!startBtn) return;
    if (!selectedCard || !selectedCard.isConnected) selectedCard = document.querySelector('.mode-grid .mode-card.is-selected') || document.querySelector('.mode-grid .mode-card');
    if (!selectedCard) return;
    var nameEl = document.getElementById('pgStartName');
    var chipEl = document.getElementById('pgStartChip');
    var swatch = document.getElementById('pgStartSwatch');
    var cardName = selectedCard.querySelector('.mc-name');
    var cardChipKeyNode = selectedCard.querySelector('.mc-chip [data-pg-text]');
    if (nameEl && cardName) {
      nameEl.textContent = (cardName.textContent || cardName.innerText || '').trim();
      var key = cardName.getAttribute('data-i18n');
      if (key && cardName.textContent.trim() !== nameEl.textContent.trim()) {
        // cardName is the source of truth (already translated by i18n engine)
      }
    }
    if (chipEl) {
      if (cardChipKeyNode) {
        var ck = cardChipKeyNode.getAttribute('data-pg-text');
        if (ck) {
          chipEl.setAttribute('data-pg-text', ck);
          chipEl.textContent = t(ck);
        }
      } else {
        chipEl.textContent = '';
      }
    }
    if (swatch) swatch.style.background = selectedCard.getAttribute('data-color') || '#ffe169';
    var href = selectedCard.getAttribute('href');
    if (href) startBtn.setAttribute('href', href);
    startBtn.setAttribute('data-mode', selectedCard.getAttribute('data-mode') || '');
  }

  function selectCard(card) {
    var cards = document.querySelectorAll('.mode-grid .mode-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('is-selected', cards[i] === card);
    selectedCard = card;
    syncStartBar();
  }

  function initLobbyCards() {
    var startBtn = document.getElementById('pgLobbyStartBtn');
    if (!startBtn) return;
    var cards = document.querySelectorAll('.mode-grid .mode-card');
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        if (card.classList.contains('is-selected')) selectedCard = card;
        card.addEventListener('click', function (e) {
          if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          // Direct entry: let the native <a class="mode-card" href="..."> navigate into the mode.
          selectCard(card);
        });
      })(cards[i]);
    }
    if (!selectedCard) selectedCard = cards[0] || null;
    syncStartBar();
    var diff = document.getElementById('lobbyDiff');
    if (diff) {
      diff.addEventListener('click', function () {
        setTimeout(syncStartBar, 30);
        setTimeout(syncStartBar, 150);
      });
    }
    // wireDifficulty() rewrites card hrefs asynchronously after i18n ready / boot
    setTimeout(syncStartBar, 200);
    setTimeout(syncStartBar, 700);
    setTimeout(syncStartBar, 1600);
  }

  var activeFilter = 'all';

  function applyDirectoryFilter() {
    var grid = document.getElementById('pgAllGamesGrid');
    if (!grid) return;
    var input = document.getElementById('pgSearchInput');
    var q = ((input && input.value) || '').trim().toLowerCase();
    var tiles = grid.querySelectorAll('.game-tile');
    var shown = 0;
    for (var i = 0; i < tiles.length; i++) {
      var el = tiles[i];
      var tags = (el.getAttribute('data-tags') || '').split(/\s+/);
      var kw = (el.getAttribute('data-kw') || '') + ' ' + (el.textContent || '');
      var okTag = activeFilter === 'all' || tags.indexOf(activeFilter) !== -1;
      var okQ = !q || kw.toLowerCase().indexOf(q) !== -1;
      var show = okTag && okQ;
      el.hidden = !show;
      el.style.display = show ? '' : 'none';
      if (show) shown++;
    }
    var empty = document.getElementById('pgEmptyState');
    if (empty) empty.style.display = shown === 0 ? '' : 'none';
  }

  function setFilter(f) {
    activeFilter = f;
    var tabs = document.querySelectorAll('.ftab[data-filter]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-selected', tabs[i].getAttribute('data-filter') === f ? 'true' : 'false');
    }
    applyDirectoryFilter();
  }

  function initDirectory() {
    var tabs = document.querySelectorAll('.ftab[data-filter]');
    for (var i = 0; i < tabs.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { setFilter(btn.getAttribute('data-filter') || 'all'); });
      })(tabs[i]);
    }
    var input = document.getElementById('pgSearchInput');
    if (input) input.addEventListener('input', applyDirectoryFilter);
    var reset = document.getElementById('pgResetFilters');
    if (reset) {
      reset.addEventListener('click', function () {
        if (input) input.value = '';
        setFilter('all');
      });
    }
  }

  function initNavActions() {
    var searchBtns = document.querySelectorAll('.js-focus-search');
    for (var i = 0; i < searchBtns.length; i++) {
      searchBtns[i].addEventListener('click', function () {
        var input = document.getElementById('pgSearchInput');
        var section = document.getElementById('all-games');
        if (section && section.scrollIntoView) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (input) setTimeout(function () { input.focus({ preventScroll: true }); }, 350);
      });
    }
    var randBtns = document.querySelectorAll('.js-random');
    for (var j = 0; j < randBtns.length; j++) {
      randBtns[j].addEventListener('click', function () {
        var slug = SLUGS[Math.floor(Math.random() * SLUGS.length)];
        var lang = curLang();
        location.href = '/games/' + slug + '/lobby/' + (lang !== 'en' ? '?lang=' + lang : '');
      });
    }
    var railBtns = document.querySelectorAll('.rail-btn[data-rail-target]');
    for (var k = 0; k < railBtns.length; k++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var target = document.getElementById(btn.getAttribute('data-rail-target') || '');
          if (!target) return;
          var dir = btn.getAttribute('data-dir') === 'prev' ? -1 : 1;
          target.scrollBy({ left: dir * Math.max(220, target.clientWidth * 0.72), behavior: 'smooth' });
        });
      })(railBtns[k]);
    }
  }

  function refreshAll() {
    applyPgDict();
    syncStartBar();
    lastLang = curLang();
  }

  function boot() {
    keepLightTheme();
    applyPgDict();
    lastLang = curLang();
    initNavActions();
    initDirectory();
    initLobbyCards();
    setTimeout(keepLightTheme, 500);
    setTimeout(keepLightTheme, 1500);
  }

  try {
    new MutationObserver(function () {
      var now = Date.now();
      if (now - lastThemeFix > 250) { lastThemeFix = now; keepLightTheme(); }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) {}

  setInterval(function () {
    keepLightTheme();
    if (curLang() !== lastLang) refreshAll();
  }, 900);

  window.addEventListener('i18n:ready', function () { setTimeout(refreshAll, 50); setTimeout(refreshAll, 600); });
  window.addEventListener('i18n:change', function () { setTimeout(refreshAll, 50); });
  window.addEventListener('language-changed', function () { setTimeout(refreshAll, 50); });
  window.addEventListener('langchange', function () { setTimeout(refreshAll, 50); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
