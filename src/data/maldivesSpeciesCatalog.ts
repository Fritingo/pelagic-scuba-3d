export interface MaldivesSpeciesProfile {
  id: string;
  commonName: string;
  scientificName: string;
  category: string;
  zone: string;
  scheduleHint: string;
  bioSummary: string;
  respirationNote: string;
  maldivesEcologyFact: string;
  conservationStatus: string;
  sizeInfo: string;
  depthRange: string;
  cameraRadius: number;
}

/**
 * Authoritative Maldives marine species catalog shared by the 3D ecosystem
 * simulation and the HUD Ecological Observation Panel (生態觀測面板).
 */
export const MALDIVES_SPECIES_CATALOG: readonly MaldivesSpeciesProfile[] = [
  {
    id: 'manta',
    commonName: '珊瑚礁鬼蝠魟',
    scientificName: 'Mobula alfredi',
    category: '軟骨魚',
    zone: '芭環礁（Baa Atoll，如哈尼法魯灣 Hanifaru Bay）、北馬列環礁、阿里環礁',
    scheduleHint: '5 月～11 月（西南季風雨季，浮游生物最豐富）；白天漲退潮交界最活躍',
    bioSummary:
      '體寬可達 3～5 公尺、無尾刺，以濾食浮游生物為主；常在清潔站盤旋讓清潔魚清理寄生蟲，或在表層翻滾迴游濾食，繁殖季可見多隻雄魚尾隨雌魚組成「求偶列車」。',
    respirationNote: '強制撞擊換氣（須持續滑翔讓水流經鰓裂）',
    maldivesEcologyFact:
      '馬爾地夫擁有全球已知最大規模的珊瑚礁鬼蝠魟族群（逾 5,000 隻登記個體）。西南季風期間，聯合國教科文組織生物圈保護區「哈尼法魯灣」會匯聚數百隻鬼蝠魟上演著名的氣旋式集體濾食與求偶列車奇觀。',
    conservationStatus: 'IUCN 易危 (VU) · 馬爾地夫全境受保護',
    sizeInfo: '翼展 3～5 公尺',
    depthRange: '0～25 公尺',
    cameraRadius: 6.4,
  },
  {
    id: 'whale-shark',
    commonName: '鯨鯊',
    scientificName: 'Rhincodon typus',
    category: '軟骨魚',
    zone: '南阿里環礁海洋保護區（SAMPA，Maamigili 外海）',
    scheduleHint: '全年皆有機會，5 月～11 月（尤其 8～11 月）高機率；白天表層至中層持續巡游',
    bioSummary:
      '世界體型最大的魚類，性情溫馴，體表具如指紋般獨一無二的白色斑點與條紋，終生持續於水層中緩慢巡航並以鰓耙濾食浮游生物與小魚蝦。',
    respirationNote: '強制撞擊換氣＋主動吸濾（終生持續游泳呼吸）',
    maldivesEcologyFact:
      '南阿里環礁外海是全球極少數「全年皆可目擊」鯨鯊的棲地，研究發現此處多為年輕雄性個體，牠們白天停留在溫暖表層水域吸收熱量，入夜後潛往深海覓食以調節體溫。',
    conservationStatus: 'IUCN 瀕危 (EN) · 馬爾地夫 1995 年起全面禁捕',
    sizeInfo: '體長 5～12 公尺',
    depthRange: '0～30 公尺',
    cameraRadius: 9.8,
  },
  {
    id: 'grey-reef',
    commonName: '灰礁鯊',
    scientificName: 'Carcharhinus amblyrhynchos',
    category: '軟骨魚',
    zone: '阿里環礁、費利杜環礁（Vaavu Atoll）、拉環礁（Lhaviyani Atoll）水道',
    scheduleHint: '全年可見，12 月～4 月乾季能見度高、水道入流（Kandu）頂流時最易成群聚集',
    bioSummary:
      '體型流線、好奇心強且游速敏捷，尾鰭後緣具鮮明黑色寬帶。必須 24 小時持續游泳以維持鰓部換氣，常成群於強流環礁水道口逆流巡邏、追逐獵物或展開求偶追隨。',
    respirationNote: '強制撞擊換氣（24 小時須持續游泳呼吸）',
    maldivesEcologyFact:
      '馬爾地夫於 2010 年宣布全境海域為鯊魚保護區，使灰礁鯊族群高度穩定。牠們善於利用環礁水道（Kandu）的強勁入流作為「天然跑步機」，減少擺尾耗能同時保持高含氧水流流經鰓裂。',
    conservationStatus: 'IUCN 瀕危 (EN) · 馬爾地夫全國鯊魚保護區',
    sizeInfo: '體長 1.5～2.2 公尺',
    depthRange: '8～40 公尺',
    cameraRadius: 6.4,
  },
  {
    id: 'whitetip-reef',
    commonName: '白鰭礁鯊',
    scientificName: 'Triaenodon obesus',
    category: '軟骨魚',
    zone: '各大環礁礁盤、度假村 House Reef、珊瑚礁外緣沙道',
    scheduleHint: '全年可見；白天於礁緣低速貼礁巡游，黃昏與夜潛轉為高速敏捷獵食',
    bioSummary:
      '背鰭與尾鰭尖端呈明顯雪白色，身軀修長靈活，能輕易鑽入珊瑚礁縫隙追捕夜行性礁魚與章魚；白天沿礁盤慢速巡航，入夜後集結穿梭礁頂狩獵。',
    respirationNote: '撞擊換氣為主＋具頰部泵水能力（仍常維持低速貼礁巡游）',
    maldivesEcologyFact:
      '白鰭礁鯊具高度棲地忠誠度，同一群個體會長年駐守在馬爾地夫同一座環礁礁盤內；雖具備頰部泵水能力，但白天在清澈礁緣仍常保持緩慢貼底游動以巡視領地並維持高效率換氣。',
    conservationStatus: 'IUCN 易危 (VU) · 馬爾地夫全國鯊魚保護區',
    sizeInfo: '體長 1.2～1.8 公尺',
    depthRange: '3～30 公尺',
    cameraRadius: 5.2,
  },
  {
    id: 'blacktip-reef',
    commonName: '黑鰭礁鯊',
    scientificName: 'Carcharhinus melanopterus',
    category: '軟骨魚',
    zone: '度假村淺灘潟湖、水上屋木樁下與淺珊瑚礁坪',
    scheduleHint: '全年 24 小時持續巡游；白天於極淺白沙潟湖最易近距離目擊',
    bioSummary:
      '體型嬌小精悍，各魚鰭末端帶有醒目黑邊與白色次緣。屬強制撞擊換氣型鯊魚，日夜皆須持續游動，常在馬爾地夫水上屋下方與白沙淺潟湖中巡弋捕食銀魚與烏魚。',
    respirationNote: '強制撞擊換氣（日夜皆須持續游泳呼吸）',
    maldivesEcologyFact:
      '馬爾地夫的淺水白沙潟湖是黑鰭礁鯊幼鯊的天然育嬰場，淺灘水深讓大型外海掠食者難以進入；幼鯊與成鯊終日不停穿梭於水上屋棧橋與礁坪邊緣，成為馬爾地夫最具代表性的淺水生態風景。',
    conservationStatus: 'IUCN 易危 (VU) · 馬爾地夫全國鯊魚保護區',
    sizeInfo: '體長 1.0～1.6 公尺',
    depthRange: '0.5～12 公尺',
    cameraRadius: 5.0,
  },
  {
    id: 'eagle-ray',
    commonName: '斑點鷹魟',
    scientificName: 'Aetobatus narinari',
    category: '軟骨魚',
    zone: '北馬列環礁、南馬列環礁、阿里環礁水道',
    scheduleHint: '全年可見，12 月～4 月乾季入流強勁且能見度佳時最常出現大群 V 字編隊',
    bioSummary:
      '背部深藍並佈滿獨特白色斑點，吻部似鴨嘴、尾部極長。善於迎著環礁海流編隊滑翔，覓食時會俯衝貼近白沙挖掘貝類與甲殼類，求偶時則以緊密縱隊同步翻飛。',
    respirationNote: '主動游泳撞擊換氣（偶於沙地以噴水孔輔助吸氧）',
    maldivesEcologyFact:
      '斑點鷹魟擁有如齒板般堅硬的上下顎，能輕鬆壓碎馬爾地夫沙底硬殼雙殼貝與寄居蟹；每當東北乾季水道流強時，潛水員常可見十餘隻鷹魟整齊排成飛鳥般的編隊逆流懸停。',
    conservationStatus: 'IUCN 瀕危 (EN) · 馬爾地夫禁止捕撈所有魟魚',
    sizeInfo: '翼展 1.5～3.0 公尺',
    depthRange: '3～30 公尺',
    cameraRadius: 6.2,
  },
  {
    id: 'hawksbill',
    commonName: '玳瑁',
    scientificName: 'Eretmochelys imbricata',
    category: '海龜',
    zone: '南北馬列環礁、芭環礁、阿里環礁珊瑚礁壁',
    scheduleHint: '全年可見；白天多於淺至中層珊瑚礁壁進食與上浮換氣，夜間於礁壁凹處休眠',
    bioSummary:
      '嘴部呈狹長鷹喙狀，背甲琥珀色玳瑁花紋鮮豔交錯，主要以海綿、軟珊瑚與藻類為食，每隔一段時間需優雅上浮至水面換氣，對保持距離的潛水員十分淡定。',
    respirationNote: '肺呼吸（爬蟲類，需定時上浮至海面換氣）',
    maldivesEcologyFact:
      '玳瑁是馬爾地夫珊瑚礁的「生態園丁」——牠們能消化對多數魚類有毒的海綿，防止海綿過度增生覆蓋造礁石珊瑚，對維持馬爾地夫環礁的生物多樣性至關重要。',
    conservationStatus: 'IUCN 極危 (CR) · 馬爾地夫 1995 年起全面受保護',
    sizeInfo: '背甲長 65～90 公分',
    depthRange: '2～25 公尺',
    cameraRadius: 4.2,
  },
  {
    id: 'green-turtle',
    commonName: '綠蠵龜',
    scientificName: 'Chelonia mydas',
    category: '海龜',
    zone: '各地珊瑚礁、拉環礁（Lhaviyani Atoll）海草床',
    scheduleHint: '全年可見；白天於海草床與平緩礁區啃食海草並定時上浮換氣，夜間靜臥礁石休息',
    bioSummary:
      '體型較玳瑁圓潤大型，成龜為純素食者，以海草與藻類為主食，常在陽光灑落的海草床上緩慢低頭啃食，或於清潔礁頂讓小魚清理背甲附著藻類。',
    respirationNote: '肺呼吸（爬蟲類，覓食時可閉氣 20～40 分鐘後上浮換氣）',
    maldivesEcologyFact:
      '馬爾地夫拉環礁（Lhaviyani Atoll）擁有印度洋最豐饒的綠蠵龜族群之一。牠們不斷修剪海草嫩葉的進食習性，能促進海草床新陳代謝與碳匯封存，同時為無數幼魚提供庇護所。',
    conservationStatus: 'IUCN 瀕危 (EN) · 馬爾地夫全面受保護',
    sizeInfo: '背甲長 90～120 公分',
    depthRange: '2～20 公尺',
    cameraRadius: 4.4,
  },
  {
    id: 'napoleon',
    commonName: '蘇眉魚（曲紋唇魚）',
    scientificName: 'Cheilinus undulatus',
    category: '大型硬骨魚',
    zone: '阿里環礁、馬列環礁、美慕環礁（Meemu Atoll）水道口與外礁斜坡',
    scheduleHint: '全年可見；白天在水道口頂流巡邏、覓食或於清潔站懸停，夜間躲藏礁洞',
    bioSummary:
      '額頭具標誌性隆起、厚唇且體表呈藍綠色交織迷宮細紋，依靠寬大胸鰭如划槳般穩定推進，常在礁頂停懸讓清潔魚清理鰓部寄生蟲。',
    respirationNote: '鰓蓋主動泵水換氣（可輕鬆定點懸停觀察礁壁）',
    maldivesEcologyFact:
      '蘇眉魚是珊瑚礁少數能捕食有毒「棘冠海星（Crown-of-Thorns Starfish）」的天敵，堪稱馬爾地夫珊瑚礁的守護者；且為先雌後雄的性轉變魚類，成長極緩慢，在馬爾地夫嚴禁出口捕撈。',
    conservationStatus: 'IUCN 瀕危 (EN) · 馬爾地夫 1995 年起全面禁捕',
    sizeInfo: '體長 1.0～1.9 公尺',
    depthRange: '5～35 公尺',
    cameraRadius: 4.8,
  },
  {
    id: 'nurse-shark',
    commonName: '護士鯊（鏽色鬚鯊）',
    scientificName: 'Nebrius ferrugineus',
    category: '軟骨魚',
    zone: '費利杜環礁（Vaavu Atoll，如 Alimatha 碼頭外礁）',
    scheduleHint: '全年可見；白天沿外礁低速貼底游動，黃昏與夜潛轉為高度活躍集體進食',
    bioSummary:
      '體色呈溫潤黃褐色、吻部具一對靈敏味覺觸鬚，性情溫和。游姿沉穩緩慢，能以強大口腔負壓將藏於珊瑚縫隙的甲殼類與小魚瞬間吸入進食。',
    respirationNote: '頰部泵水換氣＋持續低速貼底巡游',
    maldivesEcologyFact:
      '費利杜環礁的 Alimatha 是全球最負盛名的護士鯊夜潛勝地，入夜後數十隻鏽色鬚鯊會自外礁匯聚，展現極具張力的群體巡航與吸食覓食行為，白天則多沿深沙與礁岩邊緣緩慢游弋。',
    conservationStatus: 'IUCN 易危 (VU) · 馬爾地夫全國鯊魚保護區',
    sizeInfo: '體長 2.0～3.0 公尺',
    depthRange: '3～25 公尺',
    cameraRadius: 5.5,
  },
  {
    id: 'hammerhead',
    commonName: '雙髻鯊（鎚頭鯊）',
    scientificName: 'Sphyrna lewini',
    category: '軟骨魚',
    zone: '拉斯杜環礁（Rasdhoo Atoll，如 Madivaru 外海深藍斷崖）',
    scheduleHint: '12 月～4 月東北乾季 × 清晨日出前後（05:00～08:00）短暫上浮至斷崖外緣',
    bioSummary:
      '頭部兩側呈 T 字鎚狀翼面，雙眼與勞倫氏壺腹電場感應器分佈極廣。屬高度耗氧的強制撞擊換氣鯊魚，終生不可停止游泳，常以微幅傾側泳姿節省游動能耗。',
    respirationNote: '強制撞擊換氣（終生持續游泳 · 傾側節能泳姿）',
    maldivesEcologyFact:
      '馬爾地夫拉斯杜環礁的清晨深藍潛水聞名世界：雙髻鯊在日出微光下自 100 公尺以上深海短暫上浮至斷崖外緣巡航，有時也會靠近礁牆尋求清潔魚清理體表，待陽光直射後旋即重返深藍外海。',
    conservationStatus: 'IUCN 極危 (CR) · 馬爾地夫全國鯊魚保護區',
    sizeInfo: '體長 2.5～3.8 公尺',
    depthRange: '12～45 公尺',
    cameraRadius: 7.2,
  },
  {
    id: 'bluespotted-ray',
    commonName: '藍點箱魟',
    scientificName: 'Taeniura lymma',
    category: '軟骨魚',
    zone: '各大環礁珊瑚礁盤與白沙地交界處',
    scheduleHint: '全年可見；白天於陽光礁沙交界貼地滑行進食，夜間躲藏於珊瑚岩下',
    bioSummary:
      '圓卵形體盤呈亮黃綠色並佈滿螢光藍點，尾側帶兩條亮藍條紋。性格害羞警覺，常緊貼白沙波狀拍動胸鰭滑行，並以噴水方式翻開細沙捕食底棲蝦蟹與多毛類。',
    respirationNote: '眼後噴水孔主動泵水換氣（可伏沙短憩或貼沙滑行）',
    maldivesEcologyFact:
      '藍點箱魟鮮豔的螢光藍斑其實是演化出的警戒色，提醒掠食者其尾部長有毒刺；牠們常跟隨翻沙覓食的羊魚與龍頭魚身旁，伺機撿食被驚動的沙底小生物。',
    conservationStatus: 'IUCN 近危 (NT) · 馬爾地夫禁止捕撈所有魟魚',
    sizeInfo: '體盤寬 30～45 公分',
    depthRange: '1～20 公尺',
    cameraRadius: 3.8,
  },
  {
    id: 'wreck-1',
    commonName: '環礁深海沉船',
    scientificName: 'Maldives Reef Wreck',
    category: '海底地標',
    zone: '外礁深水斜坡（-18m 人工魚礁區）',
    scheduleHint: '全年可探訪；深水光線較暗，建議開啟潛水探照手電筒觀察',
    bioSummary:
      '沉沒於馬爾地夫外礁斜坡的探勘船骸，船體已覆滿軟珊瑚、海扇與海綿，吸引大量擬花鮨、玻璃魚與發光水母群棲息。',
    respirationNote: '人工魚礁微型生態系（全年穩定庇護所）',
    maldivesEcologyFact:
      '馬爾地夫多座知名沉船（如 Kuda Giri、Maldives Victory）皆在數年間演化成生機盎然的立體珊瑚礁，為水流強勁的外礁斜坡提供避流洞穴與豐富的生物附著基質。',
    conservationStatus: '海洋保護區潛點 · 請保持中性浮力避免觸碰珊瑚',
    sizeInfo: '船長約 12 公尺',
    depthRange: '14～19 公尺',
    cameraRadius: 10.5,
  },
];

export const MALDIVES_SPECIES_BY_ID: ReadonlyMap<string, MaldivesSpeciesProfile> = new Map(
  MALDIVES_SPECIES_CATALOG.map((item) => [item.id, item])
);
