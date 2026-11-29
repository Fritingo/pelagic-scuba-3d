export interface MaldivesSpeciesProfile {
  id: string;
  commonName: string;
  scientificName: string;
  category: string;
  zone: string;
  scheduleHint: string;
  bioSummary: string;
  sizeInfo: string;
  depthRange: string;
  cameraRadius: number;
}

/**
 * Authoritative Maldives marine species catalog shared by the 3D ecosystem
 * simulation and the HUD Observation Log Detail Card (觀測日誌詳細資訊卡).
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
      '體寬可達 3～5 公尺、無尾刺，以濾食浮游生物為主；常在清潔站（Cleaning Station）盤旋讓清潔魚清理寄生蟲，或於表層張口迴游進食。',
    sizeInfo: '翼展 3～5 公尺',
    depthRange: '0～25 公尺',
    cameraRadius: 6.4,
  },
  {
    id: 'whale-shark',
    commonName: '鯨鯊',
    scientificName: 'Rhincodon typus',
    category: '軟骨魚',
    zone: '南阿里環礁（South Ari Atoll，如 Maamigili 外海）',
    scheduleHint: '全年皆有機會，5 月～11 月（尤其 8～11 月）高機率；白天表層至中層巡游',
    bioSummary:
      '世界體型最大的魚類，性情溫馴，體表具獨特白色斑點與條紋，以濾食浮游生物與小型魚蝦為生，常沿外礁斜坡緩慢巡弋。',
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
      '體型流線、好奇心強且游泳速度快，尾鰭後緣具明顯黑色寬帶，常成群巡游於水流強勁的環礁水道入口處。',
    sizeInfo: '體長 1.5～2.2 公尺',
    depthRange: '8～40 公尺',
    cameraRadius: 6.4,
  },
  {
    id: 'whitetip-reef',
    commonName: '白鰭礁鯊',
    scientificName: 'Triaenodon obesus',
    category: '軟骨魚',
    zone: '各大環礁礁盤、度假村 House Reef、水道沙地',
    scheduleHint: '全年可見；白天靜止趴臥沙地休息，黃昏與夜潛成群穿梭礁盤活躍獵食',
    bioSummary:
      '背鰭與尾鰭尖端呈明顯白色，能於靜止狀態靠頰部泵水呼吸，白天常成群趴臥沙地或礁石洞穴休息，夜晚轉為敏捷獵手。',
    sizeInfo: '體長 1.2～1.8 公尺',
    depthRange: '3～30 公尺',
    cameraRadius: 5.2,
  },
  {
    id: 'blacktip-reef',
    commonName: '黑鰭礁鯊',
    scientificName: 'Carcharhinus melanopterus',
    category: '軟骨魚',
    zone: '度假村淺灘潟湖、各地淺礁坪與珊瑚礁邊緣',
    scheduleHint: '全年可見；白天於淺水礁坪與白沙潟湖最易目擊',
    bioSummary:
      '體型較嬌小、游姿俐落，各魚鰭末端具鮮明黑色邊緣與白色次緣，習慣在極淺的馬爾地夫白沙潟湖與珊瑚礁邊緣巡游。',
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
      '背部深色並佈滿白色斑點，吻部似鴨嘴、尾部極長，善於利用強流如鳥群般成群編隊滑翔，以沙地貝類與甲殼類為食。',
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
    scheduleHint: '全年可見；白天多於淺至中層珊瑚礁壁覓食與上浮換氣，夜間於礁壁凹處休眠',
    bioSummary:
      '嘴部呈鷹喙狀尖嘴，背甲琥珀色玳瑁花紋鮮豔交錯，主要以海綿、軟珊瑚與藻類為食，性格沉穩且對潛水員較不畏懼。',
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
    scheduleHint: '全年可見；白天於海草床與平緩礁區緩慢覓食，夜間靜臥礁石休息',
    bioSummary:
      '體型較玳瑁圓潤大型，成龜以海草與藻類為主食，常在平緩礁石平台休息或於陽光灑落的海草床上悠閒滑行。',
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
    scheduleHint: '全年可見；白天在水道口與外礁斜坡頂流巡邏，夜間躲藏於礁洞休息',
    bioSummary:
      '額頭具明顯隆起、厚唇且體色呈藍綠色並帶迷宮般細緻紋路，為珊瑚礁大型指標魚種，亦是少數會捕食棘冠海星的礁魚。',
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
    scheduleHint: '全年可見；白天常多隻疊臥礁岩沙地午睡，黃昏與夜潛轉為最活躍覓食時段',
    bioSummary:
      '體色呈溫潤黃褐色、吻部具一對明顯感官觸鬚，性情溫和，白天喜群聚於礁岩縫隙休息，入夜後成群出沒於外礁獵食甲殼類與小魚。',
    sizeInfo: '體長 2.0～3.0 公尺',
    depthRange: '3～25 公尺',
    cameraRadius: 5.5,
  },
  {
    id: 'hammerhead',
    commonName: '雙髻鯊（鎚頭鯊）',
    scientificName: 'Sphyrna lewini',
    category: '軟骨魚',
    zone: '拉斯杜環礁（Rasdhoo Atoll，如 Madivaru 外海深藍懸崖）',
    scheduleHint: '12 月～4 月東北乾季 × 清晨日出前後（05:00～08:00）短暫上浮至懸崖外緣',
    bioSummary:
      '頭部兩側呈獨特 T 字鎚狀突起，可擴大視覺與勞倫氏壺腹電場感應範圍，乾季拂曉時分會自深海成群上浮巡航。',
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
    scheduleHint: '全年可見；白天於陽光礁沙交界貼地滑行覓食，夜間躲藏於珊瑚岩下',
    bioSummary:
      '圓卵形體盤呈亮黃綠色並佈滿鮮豔螢光藍點，尾側帶兩條亮藍條紋，性格害羞，常緊貼白沙與礁石邊緣滑行尋找底棲小生物。',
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
      '沉沒於馬爾地夫外礁斜坡的探勘船骸，船體已覆滿珊瑚與海綿，吸引大量擬花鮨、玻璃魚與發光水母群棲息。',
    sizeInfo: '船長約 12 公尺',
    depthRange: '14～19 公尺',
    cameraRadius: 10.5,
  },
];

export const MALDIVES_SPECIES_BY_ID: ReadonlyMap<string, MaldivesSpeciesProfile> = new Map(
  MALDIVES_SPECIES_CATALOG.map((item) => [item.id, item])
);
