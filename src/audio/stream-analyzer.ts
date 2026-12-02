/*
 * Streaming level/spectrum analyzer for internet radio streams (MP3 and ADTS AAC).
 *
 * The MP3 part is a port of the Layer III front end of minimp3 by lieff
 * (https://github.com/lieff/minimp3, CC0 1.0 / public domain): frame sync and header
 * validation, side info, bit reservoir, scalefactors, Huffman decoding with
 * requantization, and mid/side stereo. Decoding stops at the requantized MDCT-domain
 * spectrum (576 lines per granule and channel); antialias, IMDCT and synthesis are
 * skipped, and intensity stereo is ignored. AAC gets no spectral decode: ADTS headers
 * give timing and the first element's global_gain gives a coarse level.
 *
 * Pure TypeScript for QuickJS: no Node APIs, no allocations per spectral line.
 */

export interface Slice {
  /**
   * Stream time in seconds from the first byte pushed: where this slice starts. Bytes lost
   * to garbage or resync count as whole frames, so `at` stays on the stream's timeline. MP3
   * times include the ~544-sample decoder delay, so they line up with decoded PCM.
   */
  at: number;
  /** Seconds this slice covers (576 / sampleRate for MP3 granules, 1024 / sampleRate for AAC frames). */
  duration: number;
  /** Loudness per channel in dBFS, clamped to [-80, 0]; mono repeats the one channel. */
  level: [number, number];
  /**
   * Energy of each band in dB (same scale as level), mel-spaced band edges from 40 Hz to
   * 12 kHz (capped at Nyquist); null when the codec gives only a level. Each band is that
   * band's share of the mean square averaged over channels, so the bands' powers sum to
   * roughly the channel-average level; clamped to [-80, 0]. A fresh array per slice.
   */
  bands: Float32Array | null;
}

export interface StreamFormat {
  codec: "mp3" | "aac";
  sampleRate: number;
  channels: number;
  bitrate: number | null;
}

// Tables from minimp3 (L3_read_side_info, L3_decode_scalefactors, L3_huffman).
const HUFF_TABS = new Int16Array([
  0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,785,785,785,785,784,784,784,784,513,513,513,513,513,
  513,513,513,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-255,1313,1298,1282,785,785,785,785,784,
  784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,290,288,-255,1313,1298,
  1282,769,769,769,769,529,529,529,529,529,529,529,529,528,528,528,528,528,528,528,528,512,512,512,512,512,512,512,
  512,290,288,-253,-318,-351,-367,785,785,785,785,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,
  256,256,256,256,256,256,256,819,818,547,547,275,275,275,275,561,560,515,546,289,274,288,258,-254,-287,1329,1299,
  1314,1312,1057,1057,1042,1042,1026,1026,784,784,784,784,529,529,529,529,529,529,529,529,769,769,769,769,768,768,768,
  768,563,560,306,306,291,259,-252,-413,-477,-542,1298,-575,1041,1041,784,784,784,784,769,769,769,769,256,256,256,256,
  256,256,256,256,256,256,256,256,256,256,256,256,-383,-399,1107,1092,1106,1061,849,849,789,789,1104,1091,773,773,
  1076,1075,341,340,325,309,834,804,577,577,532,532,516,516,832,818,803,816,561,561,531,531,515,546,289,289,288,258,
  -252,-429,-493,-559,1057,1057,1042,1042,529,529,529,529,529,529,529,529,784,784,784,784,769,769,769,769,512,512,512,
  512,512,512,512,512,-382,1077,-415,1106,1061,1104,849,849,789,789,1091,1076,1029,1075,834,834,597,581,340,340,339,
  324,804,833,532,532,832,772,818,803,817,787,816,771,290,290,290,290,288,258,-253,-349,-414,-447,-463,1329,1299,-479,
  1314,1312,1057,1057,1042,1042,1026,1026,785,785,785,785,784,784,784,784,769,769,769,769,768,768,768,768,-319,851,
  821,-335,836,850,805,849,341,340,325,336,533,533,579,579,564,564,773,832,578,548,563,516,321,276,306,291,304,259,
  -251,-572,-733,-830,-863,-879,1041,1041,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,
  256,256,256,256,256,-511,-527,-543,1396,1351,1381,1366,1395,1335,1380,-559,1334,1138,1138,1063,1063,1350,1392,1031,
  1031,1062,1062,1364,1363,1120,1120,1333,1348,881,881,881,881,375,374,359,373,343,358,341,325,791,791,1123,1122,-703,
  1105,1045,-719,865,865,790,790,774,774,1104,1029,338,293,323,308,-799,-815,833,788,772,818,803,816,322,292,307,320,
  561,531,515,546,289,274,288,258,-251,-525,-605,-685,-765,-831,-846,1298,1057,1057,1312,1282,785,785,785,785,784,784,
  784,784,769,769,769,769,512,512,512,512,512,512,512,512,1399,1398,1383,1367,1382,1396,1351,-511,1381,1366,1139,1139,
  1079,1079,1124,1124,1364,1349,1363,1333,882,882,882,882,807,807,807,807,1094,1094,1136,1136,373,341,535,535,881,775,
  867,822,774,-591,324,338,-671,849,550,550,866,864,609,609,293,336,534,534,789,835,773,-751,834,804,308,307,833,788,
  832,772,562,562,547,547,305,275,560,515,290,290,-252,-397,-477,-557,-622,-653,-719,-735,-750,1329,1299,1314,1057,
  1057,1042,1042,1312,1282,1024,1024,785,785,785,785,784,784,784,784,769,769,769,769,-383,1127,1141,1111,1126,1140,
  1095,1110,869,869,883,883,1079,1109,882,882,375,374,807,868,838,881,791,-463,867,822,368,263,852,837,836,-543,610,
  610,550,550,352,336,534,534,865,774,851,821,850,805,593,533,579,564,773,832,578,578,548,548,577,577,307,276,306,291,
  516,560,259,259,-250,-2107,-2507,-2764,-2909,-2974,-3007,-3023,1041,1041,1040,1040,769,769,769,769,256,256,256,256,
  256,256,256,256,256,256,256,256,256,256,256,256,-767,-1052,-1213,-1277,-1358,-1405,-1469,-1535,-1550,-1582,-1614,
  -1647,-1662,-1694,-1726,-1759,-1774,-1807,-1822,-1854,-1886,1565,-1919,-1935,-1951,-1967,1731,1730,1580,1717,-1983,
  1729,1564,-1999,1548,-2015,-2031,1715,1595,-2047,1714,-2063,1610,-2079,1609,-2095,1323,1323,1457,1457,1307,1307,
  1712,1547,1641,1700,1699,1594,1685,1625,1442,1442,1322,1322,-780,-973,-910,1279,1278,1277,1262,1276,1261,1275,1215,
  1260,1229,-959,974,974,989,989,-943,735,478,478,495,463,506,414,-1039,1003,958,1017,927,942,987,957,431,476,1272,
  1167,1228,-1183,1256,-1199,895,895,941,941,1242,1227,1212,1135,1014,1014,490,489,503,487,910,1013,985,925,863,894,
  970,955,1012,847,-1343,831,755,755,984,909,428,366,754,559,-1391,752,486,457,924,997,698,698,983,893,740,740,908,
  877,739,739,667,667,953,938,497,287,271,271,683,606,590,712,726,574,302,302,738,736,481,286,526,725,605,711,636,724,
  696,651,589,681,666,710,364,467,573,695,466,466,301,465,379,379,709,604,665,679,316,316,634,633,436,436,464,269,424,
  394,452,332,438,363,347,408,393,448,331,422,362,407,392,421,346,406,391,376,375,359,1441,1306,-2367,1290,-2383,1337,
  -2399,-2415,1426,1321,-2431,1411,1336,-2447,-2463,-2479,1169,1169,1049,1049,1424,1289,1412,1352,1319,-2495,1154,
  1154,1064,1064,1153,1153,416,390,360,404,403,389,344,374,373,343,358,372,327,357,342,311,356,326,1395,1394,1137,
  1137,1047,1047,1365,1392,1287,1379,1334,1364,1349,1378,1318,1363,792,792,792,792,1152,1152,1032,1032,1121,1121,1046,
  1046,1120,1120,1030,1030,-2895,1106,1061,1104,849,849,789,789,1091,1076,1029,1090,1060,1075,833,833,309,324,532,532,
  832,772,818,803,561,561,531,560,515,546,289,274,288,258,-250,-1179,-1579,-1836,-1996,-2124,-2253,-2333,-2413,-2477,
  -2542,-2574,-2607,-2622,-2655,1314,1313,1298,1312,1282,785,785,785,785,1040,1040,1025,1025,768,768,768,768,-766,
  -798,-830,-862,-895,-911,-927,-943,-959,-975,-991,-1007,-1023,-1039,-1055,-1070,1724,1647,-1103,-1119,1631,1767,
  1662,1738,1708,1723,-1135,1780,1615,1779,1599,1677,1646,1778,1583,-1151,1777,1567,1737,1692,1765,1722,1707,1630,
  1751,1661,1764,1614,1736,1676,1763,1750,1645,1598,1721,1691,1762,1706,1582,1761,1566,-1167,1749,1629,767,766,751,
  765,494,494,735,764,719,749,734,763,447,447,748,718,477,506,431,491,446,476,461,505,415,430,475,445,504,399,460,489,
  414,503,383,474,429,459,502,502,746,752,488,398,501,473,413,472,486,271,480,270,-1439,-1455,1357,-1471,-1487,-1503,
  1341,1325,-1519,1489,1463,1403,1309,-1535,1372,1448,1418,1476,1356,1462,1387,-1551,1475,1340,1447,1402,1386,-1567,
  1068,1068,1474,1461,455,380,468,440,395,425,410,454,364,467,466,464,453,269,409,448,268,432,1371,1473,1432,1417,
  1308,1460,1355,1446,1459,1431,1083,1083,1401,1416,1458,1445,1067,1067,1370,1457,1051,1051,1291,1430,1385,1444,1354,
  1415,1400,1443,1082,1082,1173,1113,1186,1066,1185,1050,-1967,1158,1128,1172,1097,1171,1081,-1983,1157,1112,416,266,
  375,400,1170,1142,1127,1065,793,793,1169,1033,1156,1096,1141,1111,1155,1080,1126,1140,898,898,808,808,897,897,792,
  792,1095,1152,1032,1125,1110,1139,1079,1124,882,807,838,881,853,791,-2319,867,368,263,822,852,837,866,806,865,-2399,
  851,352,262,534,534,821,836,594,594,549,549,593,593,533,533,848,773,579,579,564,578,548,563,276,276,577,576,306,291,
  516,560,305,305,275,259,-251,-892,-2058,-2620,-2828,-2957,-3023,-3039,1041,1041,1040,1040,769,769,769,769,256,256,
  256,256,256,256,256,256,256,256,256,256,256,256,256,256,-511,-527,-543,-559,1530,-575,-591,1528,1527,1407,1526,1391,
  1023,1023,1023,1023,1525,1375,1268,1268,1103,1103,1087,1087,1039,1039,1523,-604,815,815,815,815,510,495,509,479,508,
  463,507,447,431,505,415,399,-734,-782,1262,-815,1259,1244,-831,1258,1228,-847,-863,1196,-879,1253,987,987,748,-767,
  493,493,462,477,414,414,686,669,478,446,461,445,474,429,487,458,412,471,1266,1264,1009,1009,799,799,-1019,-1276,
  -1452,-1581,-1677,-1757,-1821,-1886,-1933,-1997,1257,1257,1483,1468,1512,1422,1497,1406,1467,1496,1421,1510,1134,
  1134,1225,1225,1466,1451,1374,1405,1252,1252,1358,1480,1164,1164,1251,1251,1238,1238,1389,1465,-1407,1054,1101,
  -1423,1207,-1439,830,830,1248,1038,1237,1117,1223,1148,1236,1208,411,426,395,410,379,269,1193,1222,1132,1235,1221,
  1116,976,976,1192,1162,1177,1220,1131,1191,963,963,-1647,961,780,-1663,558,558,994,993,437,408,393,407,829,978,813,
  797,947,-1743,721,721,377,392,844,950,828,890,706,706,812,859,796,960,948,843,934,874,571,571,-1919,690,555,689,421,
  346,539,539,944,779,918,873,932,842,903,888,570,570,931,917,674,674,-2575,1562,-2591,1609,-2607,1654,1322,1322,1441,
  1441,1696,1546,1683,1593,1669,1624,1426,1426,1321,1321,1639,1680,1425,1425,1305,1305,1545,1668,1608,1623,1667,1592,
  1638,1666,1320,1320,1652,1607,1409,1409,1304,1304,1288,1288,1664,1637,1395,1395,1335,1335,1622,1636,1394,1394,1319,
  1319,1606,1621,1392,1392,1137,1137,1137,1137,345,390,360,375,404,373,1047,-2751,-2767,-2783,1062,1121,1046,-2799,
  1077,-2815,1106,1061,789,789,1105,1104,263,355,310,340,325,354,352,262,339,324,1091,1076,1029,1090,1060,1075,833,
  833,788,788,1088,1028,818,818,803,803,561,561,531,531,816,771,546,546,289,274,288,258,-253,-317,-381,-446,-478,-509,
  1279,1279,-811,-1179,-1451,-1756,-1900,-2028,-2189,-2253,-2333,-2414,-2445,-2511,-2526,1313,1298,-2559,1041,1041,
  1040,1040,1025,1025,1024,1024,1022,1007,1021,991,1020,975,1019,959,687,687,1018,1017,671,671,655,655,1016,1015,639,
  639,758,758,623,623,757,607,756,591,755,575,754,559,543,543,1009,783,-575,-621,-685,-749,496,-590,750,749,734,748,
  974,989,1003,958,988,973,1002,942,987,957,972,1001,926,986,941,971,956,1000,910,985,925,999,894,970,-1071,-1087,
  -1102,1390,-1135,1436,1509,1451,1374,-1151,1405,1358,1480,1420,-1167,1507,1494,1389,1342,1465,1435,1450,1326,1505,
  1310,1493,1373,1479,1404,1492,1464,1419,428,443,472,397,736,526,464,464,486,457,442,471,484,482,1357,1449,1434,1478,
  1388,1491,1341,1490,1325,1489,1463,1403,1309,1477,1372,1448,1418,1433,1476,1356,1462,1387,-1439,1475,1340,1447,1402,
  1474,1324,1461,1371,1473,269,448,1432,1417,1308,1460,-1711,1459,-1727,1441,1099,1099,1446,1386,1431,1401,-1743,1289,
  1083,1083,1160,1160,1458,1445,1067,1067,1370,1457,1307,1430,1129,1129,1098,1098,268,432,267,416,266,400,-1887,1144,
  1187,1082,1173,1113,1186,1066,1050,1158,1128,1143,1172,1097,1171,1081,420,391,1157,1112,1170,1142,1127,1065,1169,
  1049,1156,1096,1141,1111,1155,1080,1126,1154,1064,1153,1140,1095,1048,-2159,1125,1110,1137,-2175,823,823,1139,1138,
  807,807,384,264,368,263,868,838,853,791,867,822,852,837,866,806,865,790,-2319,851,821,836,352,262,850,805,849,-2399,
  533,533,835,820,336,261,578,548,563,577,532,532,832,772,562,562,547,547,305,275,560,515,290,290,288,258,
]);
const HUFF_TAB32 = new Uint8Array([
  130,162,193,209,44,28,76,140,9,9,9,9,9,9,9,9,190,254,222,238,126,94,157,157,109,61,173,205,
]);
const HUFF_TAB33 = new Uint8Array([
  252,236,220,204,188,172,156,140,124,108,92,76,60,44,28,12,
]);
const HUFF_TABINDEX = new Int16Array([
  0,32,64,98,0,132,180,218,292,364,426,538,648,746,0,1126,1460,1460,1460,1460,1460,1460,1460,1460,1842,1842,1842,1842,
  1842,1842,1842,1842,
]);
const LINBITS = new Uint8Array([
  0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,4,6,8,10,13,4,5,6,7,8,9,11,13,
]);
const SCF_LONG = new Uint8Array([
  6,6,6,6,6,6,8,10,12,14,16,20,24,28,32,38,46,52,60,68,58,54,0,12,12,12,12,12,12,16,20,24,28,32,40,48,56,64,76,90,2,2,
  2,2,2,0,6,6,6,6,6,6,8,10,12,14,16,20,24,28,32,38,46,52,60,68,58,54,0,6,6,6,6,6,6,8,10,12,14,16,18,22,26,32,38,46,54,
  62,70,76,36,0,6,6,6,6,6,6,8,10,12,14,16,20,24,28,32,38,46,52,60,68,58,54,0,4,4,4,4,4,4,6,6,8,8,10,12,16,20,24,28,34,
  42,50,54,76,158,0,4,4,4,4,4,4,6,6,6,8,10,12,16,18,22,28,34,40,46,54,54,192,0,4,4,4,4,4,4,6,6,8,10,12,16,20,24,30,38,
  46,56,68,84,102,26,0,
]);
const SCF_SHORT = new Uint8Array([
  4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0,8,8,8,8,8,8,
  8,8,8,12,12,12,16,16,16,20,20,20,24,24,24,28,28,28,36,36,36,2,2,2,2,2,2,2,2,2,26,26,26,0,4,4,4,4,4,4,4,4,4,6,6,6,6,
  6,6,8,8,8,10,10,10,14,14,14,18,18,18,26,26,26,32,32,32,42,42,42,18,18,18,0,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,
  12,12,12,14,14,14,18,18,18,24,24,24,32,32,32,44,44,44,12,12,12,0,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,
  14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0,4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,
  18,18,18,22,22,22,30,30,30,56,56,56,0,4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,6,6,6,10,10,10,12,12,12,14,14,14,16,16,16,20,20,
  20,26,26,26,66,66,66,0,4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,12,12,12,16,16,16,20,20,20,26,26,26,34,34,34,42,42,42,12,
  12,12,0,
]);
const SCF_MIXED = new Uint8Array([
  6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0,0,0,0,12,12,12,4,
  4,4,8,8,8,12,12,12,16,16,16,20,20,20,24,24,24,28,28,28,36,36,36,2,2,2,2,2,2,2,2,2,26,26,26,0,6,6,6,6,6,6,6,6,6,6,6,
  6,8,8,8,10,10,10,14,14,14,18,18,18,26,26,26,32,32,32,42,42,42,18,18,18,0,0,0,0,6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,12,
  12,12,14,14,14,18,18,18,24,24,24,32,32,32,44,44,44,12,12,12,0,0,0,0,6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,12,12,12,14,14,
  14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0,0,0,0,4,4,4,4,4,4,6,6,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,
  14,18,18,18,22,22,22,30,30,30,56,56,56,0,0,4,4,4,4,4,4,6,6,4,4,4,6,6,6,6,6,6,10,10,10,12,12,12,14,14,14,16,16,16,20,
  20,20,26,26,26,66,66,66,0,0,4,4,4,4,4,4,6,6,4,4,4,6,6,6,8,8,8,12,12,12,16,16,16,20,20,20,26,26,26,34,34,34,42,42,42,
  12,12,12,0,0,
]);
const SCF_PARTITIONS = new Uint8Array([
  6,5,5,5,6,5,5,5,6,5,7,3,11,10,0,0,7,7,7,0,6,6,6,3,8,8,5,0,8,9,6,12,6,9,9,9,6,9,12,6,15,18,0,0,6,15,12,0,6,12,9,6,6,
  18,9,0,9,9,6,12,9,9,9,9,9,9,12,6,18,18,0,0,12,12,12,0,12,9,9,6,15,12,9,0,
]);
const SCF_MOD = new Uint8Array([
  5,5,4,4,5,5,4,1,4,3,1,1,5,6,6,1,4,4,4,1,4,3,1,1,
]);
const SCFC_DECODE = new Uint8Array([
  0,1,2,3,12,5,6,7,9,10,11,13,14,15,18,19,
]);
const PREAMP = new Uint8Array([
  1,1,1,1,2,2,3,3,3,2,
]);

const MAX_RESERVOIR = 511;
const MAX_L3_FRAME = 2304;
/** Frames kept while spectra are off, about 20 s: the player plays seconds behind the stream, so a spectrum that
 * comes back has bands for what is heard at once. */
const BACKLOG_FRAMES = 768;
/** A slot of the backlog, the largest Layer III frame there is (320 kbps at 32 kHz, padded). */
const BACKLOG_SLOT = 1448;
/** Frames decoded before the first wanted one, so the bit reservoir holds what that one refers to. */
const WARMUP_SECONDS = 0.3;
const FLOOR_DB = -80;
// Bytes scanned without finding a frame of the locked codec before accepting any codec again.
const RELOCK_BYTES = 65536;

// |x|^(4/3) for every value Huffman + linbits can produce (15 + 2^13 - 1).
const POW43 = new Float32Array(8207);
for (let i = 0; i < POW43.length; i++) POW43[i] = Math.pow(i, 4 / 3);
// 2^(-q/4): scalefactor exponents are in quarter powers of two.
const POW2Q = new Float32Array(1024);
for (let i = 0; i < POW2Q.length; i++) POW2Q[i] = Math.pow(2, -i / 4);

const MP3_BITRATE = [
  // [mpeg1 ? 1 : 0][bitrate index] for Layer III, kbps
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
];
const MP3_RATE = [44100, 48000, 32000];
const AAC_RATE = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/*
 * Mean square of the decoded PCM over a granule ~= sum of squared long-block lines *
 * MP3_POWER (measured against ffmpeg: 3.0 dB). Short-block lines get an extra 1/3.
 */
const MP3_POWER = 2;
/*
 * AAC: dBFS ~= AAC_GAIN_SLOPE * global_gain + AAC_GAIN_OFFSET, fitted on five LC/HE-AAC
 * stations. global_gain is only the first scalefactor, so this tracks loudness loosely
 * (absolute error of several dB; HE-AAC's SBR band is not covered at all).
 */
const AAC_GAIN_SLOPE = 0.6;
const AAC_GAIN_OFFSET = -114;
/*
 * A granule's spectrum shows up in decoded PCM about this many samples after the
 * granule's own position (overlap-add plus synthesis filterbank; measured against ffmpeg,
 * which like most stream players does not trim the decoder delay). MP3 `at` includes it.
 */
const MP3_DELAY_SAMPLES = 544;

function db(power: number): number {
  if (!(power > 1e-8)) return FLOOR_DB;
  const v = 10 * Math.log10(power);
  return v > 0 ? 0 : v;
}

/** MSB-first bit reader with minimp3's get_bits semantics: reads past the limit return 0. */
class Bits {
  buf: Uint8Array;
  pos = 0;
  limit = 0;
  constructor(buf: Uint8Array) {
    this.buf = buf;
  }
  get(n: number): number {
    const s = this.pos & 7;
    let shl = n + s;
    let p = this.pos >> 3;
    if ((this.pos += n) > this.limit) return 0;
    const buf = this.buf;
    let next = buf[p++] & (255 >> s);
    let cache = 0;
    while ((shl -= 8) > 0) {
      cache |= next << shl;
      next = buf[p++];
    }
    return (cache | (next >> -shl)) >>> 0;
  }
}

/** Raw MDCT position -> frequency-ordered position for short/mixed blocks (minimp3's L3_reorder). */
function buildReorder(sfb: Uint8Array, off: number, nLong: number): Uint16Array {
  const perm = new Uint16Array(576);
  let src = 0;
  let i = 0;
  for (; i < nLong; i++) {
    const len = sfb[off + i];
    for (let k = 0; k < len; k++, src++) perm[src] = src;
  }
  for (;;) {
    const len = sfb[off + i];
    if (!len || src + 3 * len > 576) break;
    for (let w = 0; w < 3; w++) {
      for (let k = 0; k < len; k++) perm[src + w * len + k] = src + 3 * k + w;
    }
    src += 3 * len;
    i += 3;
  }
  for (; src < 576; src++) perm[src] = src;
  return perm;
}

/**
 * Sparse line->band weights: each spectral line spreads its energy over the bands it
 * overlaps, so bands narrower than a line (low frequencies) still get a share.
 */
class BandMap {
  line: Uint16Array;
  band: Uint8Array;
  weight: Float32Array;
  count: number;
  constructor(lines: number, lineHz: number, bandCount: number, sampleRate: number) {
    // Above ~12 kHz broadcast MP3 carries little (encoders low-pass at 16 kHz or below): bands there would sit idle.
    const fmax = Math.min(12000, sampleRate / 2);
    const edges = new Float64Array(bandCount + 1);
    // Mel-spaced edges: wider than a log scale in the bass, where a granule's lines are ~40 Hz apart, so each band
    // still gets lines of its own instead of sharing one with its neighbors.
    const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
    const lo = mel(40);
    const hi = mel(fmax);
    for (let j = 0; j <= bandCount; j++) edges[j] = 700 * (Math.pow(10, (lo + ((hi - lo) * j) / bandCount) / 2595) - 1);
    const line: number[] = [];
    const band: number[] = [];
    const weight: number[] = [];
    let b = 0;
    for (let k = 0; k < lines && b < bandCount; k++) {
      const lo = k * lineHz;
      const hi = lo + lineHz;
      if (hi <= edges[0]) continue;
      while (b < bandCount && edges[b + 1] <= lo) b++;
      for (let j = b; j < bandCount && edges[j] < hi; j++) {
        const ov = Math.min(hi, edges[j + 1]) - Math.max(lo, edges[j]);
        if (ov > 0) {
          line.push(k);
          band.push(j);
          weight.push(ov / lineHz);
        }
      }
    }
    this.count = line.length;
    this.line = Uint16Array.from(line);
    this.band = Uint8Array.from(band);
    this.weight = Float32Array.from(weight);
  }
}

export class StreamAnalyzer {
  /** Decode MP3 spectra; off, only the frames are kept, which costs next to nothing. */
  spectra = true;

  /** Decodes spectra again, from the kept frames at stream time `from` on (where the listener is). */
  resumeSpectra(from: number): void {
    this.spectra = true;
    this.backFrom = from;
  }
  private readonly bandCount: number;
  // A ring of fixed slots, made at the first frame kept: no allocation per frame while spectra are off.
  private backlog: Uint8Array | null = null;
  private backLen = new Uint16Array(BACKLOG_FRAMES);
  private backTime = new Float64Array(BACKLOG_FRAMES);
  private backHead = 0;
  private backCount = 0;
  private backFrom = 0;
  private backBuf = new Uint8Array(MAX_L3_FRAME + 16);
  private backHb = new Bits(this.backBuf);

  // Input buffer: bytes [rd, wr) are pending; `base` is the stream offset of buf[0].
  private buf = new Uint8Array(16384);
  private rd = 0;
  private wr = 0;
  private base = 0;

  private codec = 0; // 0 unknown, 1 mp3, 2 aac
  private lock1 = 0; // header bytes 1 and 2 of the locked stream, for compatibility checks
  private lock2 = 0;
  private synced = false;
  private lostFrom = 0; // stream offset where sync was lost
  private tagBytes = 0; // ID3 bytes skipped since then (not audio, so not time)
  private skip = 0; // remaining bytes of an ID3 tag to skip
  private scanned = 0;
  private time = 0; // stream time of the next expected frame, seconds

  private fmt: StreamFormat | null = null;
  private aacBytes = 0;
  private aacSamples = 0;
  private aacLevel = FLOOR_DB;

  // MP3 decoder state.
  private reserv = new Uint8Array(MAX_RESERVOIR);
  private reservLen = 0;
  private main = new Uint8Array(MAX_RESERVOIR + MAX_L3_FRAME + 16);
  private bs = new Bits(this.main);
  private hb = new Bits(this.buf);
  private grbuf = new Float32Array(1152);
  private scf = new Float32Array(40);
  private iscf = new Uint8Array(40);
  private istPos = new Uint8Array(2 * 40);
  private scfSize = new Uint8Array(4);
  private lineE = new Float64Array(576);
  private bandE = new Float64Array(64);
  private reorder: (Uint16Array | undefined)[] = [];
  private bandMap: BandMap | null = null;
  private bandMapRate = 0;
  private nz = [0, 0];

  // Granule side info, indexed by gr * channels + ch (up to 4).
  private part23 = new Uint16Array(4);
  private bigValues = new Uint16Array(4);
  private globalGain = new Uint8Array(4);
  private sfCompress = new Uint16Array(4);
  private nLong = new Uint8Array(4);
  private nShort = new Uint8Array(4);
  private sfbKind = new Uint8Array(4); // 0 long, 1 short, 2 mixed
  private tableSel = new Uint8Array(12);
  private regionCount = new Uint8Array(12);
  private subblockGain = new Uint8Array(12);
  private preflag = new Uint8Array(4);
  private sfScale = new Uint8Array(4);
  private count1Table = new Uint8Array(4);
  private scfsi = new Uint8Array(4);
  private srIdx = 0;

  /** bandCount is clamped to 1..64. */
  constructor(bandCount = 32) {
    this.bandCount = Math.max(1, Math.min(64, Math.floor(bandCount) || 32));
  }

  get format(): StreamFormat | null {
    return this.fmt;
  }

  /** Feeds bytes as they arrive; returns the slices completed by them, in order. Never throws on bad data. */
  push(chunk: Uint8Array): Slice[] {
    const out: Slice[] = [];
    try {
      if (chunk && chunk.length) {
        this.append(chunk);
        this.process(out);
      }
    } catch {
      // Defensive only: drop a byte and start over rather than wedge on the same input.
      this.synced = false;
      this.reservLen = 0;
      if (this.rd < this.wr) this.rd++;
      this.lostFrom = this.base + this.rd;
      this.tagBytes = 0;
    }
    return out;
  }

  private append(chunk: Uint8Array): void {
    const n = chunk.length;
    if (this.wr + n > this.buf.length) {
      const pending = this.wr - this.rd;
      if (pending + n > this.buf.length) {
        let cap = this.buf.length;
        while (cap < pending + n) cap *= 2;
        const nb = new Uint8Array(cap);
        nb.set(this.buf.subarray(this.rd, this.wr));
        this.buf = nb;
        this.hb.buf = nb;
      } else {
        this.buf.copyWithin(0, this.rd, this.wr);
      }
      this.base += this.rd;
      this.wr = pending;
      this.rd = 0;
    }
    this.buf.set(chunk, this.wr);
    this.wr += n;
  }

  private process(out: Slice[]): void {
    const buf = this.buf;
    for (;;) {
      if (this.skip > 0) {
        const n = Math.min(this.skip, this.wr - this.rd);
        this.rd += n;
        this.skip -= n;
        if (this.skip > 0) return;
      }
      const avail = this.wr - this.rd;
      if (avail < 4) return;
      const pos = this.rd;
      if (this.synced) {
        const len = this.frameAt(pos, 1);
        if (len === 0) return;
        if (len > 0) {
          this.decodeFrame(pos, len, out);
          this.rd = pos + len;
          continue;
        }
        this.synced = false;
        this.reservLen = 0;
        this.lostFrom = this.base + pos;
        this.tagBytes = 0;
        this.scanned = 0;
      }
      if (buf[pos] === 0x49 && buf[pos + 1] === 0x44 && buf[pos + 2] === 0x33) {
        if (avail < 10) return;
        const tag = id3Size(buf, pos);
        if (tag > 0) {
          this.skip = tag;
          this.tagBytes += tag;
          continue;
        }
      }
      const len = this.frameAt(pos, this.codec ? 1 : 3);
      if (len === 0) return;
      if (len > 0) {
        // Count the bytes lost since sync broke as whole frames so `at` keeps pace with the stream.
        const lost = this.base + pos - this.lostFrom - this.tagBytes;
        const frames = Math.round(lost / len);
        if (frames > 0) this.time += frames * this.frameSeconds(pos);
        this.synced = true;
        this.reservLen = 0;
        this.decodeFrame(pos, len, out);
        this.rd = pos + len;
        continue;
      }
      this.rd = pos + 1;
      if (this.codec && ++this.scanned > RELOCK_BYTES) {
        this.codec = 0;
        this.scanned = 0;
      }
    }
  }

  private frameSeconds(pos: number): number {
    const b = this.buf;
    if (this.codec === 2) {
      return (1024 * ((b[pos + 6] & 3) + 1)) / AAC_RATE[(b[pos + 2] >> 2) & 15];
    }
    return (b[pos + 1] & 8 ? 1152 : 576) / mp3Rate(b[pos + 1], b[pos + 2]);
  }

  /**
   * Checks for a frame at pos followed by `matches` compatible headers.
   * Returns its length, 0 when more bytes are needed to decide, -1 when there is none.
   * A successful check also locks the codec.
   */
  private frameAt(pos: number, matches: number): number {
    const b = this.buf;
    if (b[pos] !== 0xff) return -1;
    const b1 = b[pos + 1];
    let kind = 0;
    if ((b1 & 0xf6) === 0xf0) kind = 2;
    else if ((b1 & 0xe6) === 0xe2 && mp3Valid(b1, b[pos + 2])) kind = 1;
    if (!kind || (this.codec && kind !== this.codec)) return -1;
    const h1 = b1;
    const h2 = b[pos + 2];
    if (this.codec && !headersMatch(kind, this.lock1, this.lock2, h1, h2)) return -1;
    const need = kind === 2 ? 7 : 4;
    if (this.wr - pos < need) return 0;
    const first = kind === 2 ? adtsLength(b, pos) : mp3Length(b1, h2);
    if (first <= 0) return -1;
    let q = pos;
    let len = first;
    for (let m = 0; m < matches; m++) {
      q += len;
      if (q + need > this.wr) return 0;
      if (b[q] !== 0xff || !headersMatch(kind, h1, h2, b[q + 1], b[q + 2])) return -1;
      len = kind === 2 ? adtsLength(b, q) : mp3Length(b[q + 1], b[q + 2]);
      if (len <= 0) return -1;
    }
    if (this.codec !== kind) {
      this.codec = kind;
      this.bandMap = null;
    }
    this.lock1 = h1;
    this.lock2 = h2;
    return first;
  }

  private decodeFrame(pos: number, len: number, out: Slice[]): void {
    if (this.codec === 2) this.decodeAdts(pos, len, out);
    else this.decodeMp3(pos, len, out);
  }

  // ---- AAC ----

  private decodeAdts(pos: number, len: number, out: Slice[]): void {
    const b = this.buf;
    const rate = AAC_RATE[(b[pos + 2] >> 2) & 15];
    const blocks = (b[pos + 6] & 3) + 1;
    let channels = ((b[pos + 2] & 1) << 2) | (b[pos + 3] >> 6);
    if (channels === 0 || channels > 2) channels = 2;
    this.aacBytes += len;
    this.aacSamples += 1024 * blocks;
    const bitrate = Math.round((this.aacBytes * 8 * rate) / this.aacSamples / 1000) * 1000;
    this.setFormat("aac", rate, channels, bitrate);

    const crc = (b[pos + 1] & 1) === 0;
    const hb = this.hb;
    hb.pos = (pos + 7 + (crc ? 2 * blocks : 0)) * 8;
    hb.limit = (pos + len) * 8;
    const gain = adtsGlobalGain(hb);
    if (gain >= 0) {
      const lv = AAC_GAIN_SLOPE * gain + AAC_GAIN_OFFSET;
      this.aacLevel = lv > 0 ? 0 : lv < FLOOR_DB ? FLOOR_DB : lv;
    }
    const dur = 1024 / rate;
    for (let i = 0; i < blocks; i++) {
      out.push({
        at: this.time,
        duration: dur,
        level: [this.aacLevel, this.aacLevel],
        bands: null,
      });
      this.time += dur;
    }
  }

  // ---- MP3 ----

  private decodeMp3(pos: number, len: number, out: Slice[]): void {
    const b = this.buf;
    const h1 = b[pos + 1];
    const h2 = b[pos + 2];
    const mpeg1 = (h1 & 8) !== 0;
    const rate = mp3Rate(h1, h2);
    this.setFormat("mp3", rate, (b[pos + 3] & 0xc0) === 0xc0 ? 1 : 2, MP3_BITRATE[mpeg1 ? 1 : 0][h2 >> 4] * 1000);
    const frameTime = this.time;
    this.time += (576 * (mpeg1 ? 2 : 1)) / rate;
    if (!this.spectra) {
      // Kept, not decoded: the reservoir fills again from the backlog once spectra are asked for.
      this.reservLen = 0;
      if (len > BACKLOG_SLOT) return;
      this.backlog ??= new Uint8Array(BACKLOG_FRAMES * BACKLOG_SLOT);
      const slot = (this.backHead + this.backCount) % BACKLOG_FRAMES;
      this.backlog.set(b.subarray(pos, pos + len), slot * BACKLOG_SLOT);
      this.backLen[slot] = len;
      this.backTime[slot] = frameTime;
      if (this.backCount < BACKLOG_FRAMES) this.backCount++;
      else this.backHead = (this.backHead + 1) % BACKLOG_FRAMES;
      return;
    }
    if (this.backCount) {
      this.reservLen = 0;
      const backlog = this.backlog!;
      for (let k = 0; k < this.backCount; k++) {
        const slot = (this.backHead + k) % BACKLOG_FRAMES;
        if (this.backTime[slot] < this.backFrom - WARMUP_SECONDS) continue;
        const n = this.backLen[slot];
        this.backBuf.set(backlog.subarray(slot * BACKLOG_SLOT, slot * BACKLOG_SLOT + n), 0);
        this.layer3(this.backBuf, this.backHb, 0, n, this.backTime[slot], out);
      }
      this.backHead = 0;
      this.backCount = 0;
    }
    this.layer3(b, this.hb, pos, len, frameTime, out);
  }

  private layer3(b: Uint8Array, hb: Bits, pos: number, len: number, frameTime: number, out: Slice[]): void {
    const h1 = b[pos + 1];
    const h2 = b[pos + 2];
    const h3 = b[pos + 3];
    const mpeg1 = (h1 & 8) !== 0;
    const nch = (h3 & 0xc0) === 0xc0 ? 1 : 2;
    const rate = mp3Rate(h1, h2);
    const ngr = mpeg1 ? 2 : 1;

    hb.pos = (pos + 4) * 8;
    hb.limit = (pos + len) * 8;
    if ((h1 & 1) === 0) hb.get(16); // CRC
    const mdb = this.readSideInfo(hb, h1, h2, h3);
    if (mdb < 0 || hb.pos > hb.limit) {
      this.reservLen = 0;
      return;
    }

    // L3_restore_reservoir
    const main = this.main;
    const frameBytes = (hb.limit - hb.pos) >> 3;
    const have = Math.min(this.reservLen, mdb);
    main.set(this.reserv.subarray(this.reservLen - have, this.reservLen), 0);
    main.set(b.subarray(hb.pos >> 3, (hb.pos >> 3) + frameBytes), have);
    const bs = this.bs;
    bs.pos = 0;
    bs.limit = (have + frameBytes) * 8;

    if (this.reservLen >= mdb) {
      this.istPos.fill(0);
      const ms = (h3 & 0xe0) === 0x60;
      const iStereo = (h3 & 0x10) !== 0;
      if (this.bandMapRate !== rate || !this.bandMap) {
        this.bandMap = new BandMap(576, rate / 1152, this.bandCount, rate);
        this.bandMapRate = rate;
      }
      const g = this.grbuf;
      const dur = 576 / rate;
      for (let gr = 0; gr < ngr; gr++) {
        g.fill(0);
        for (let ch = 0; ch < nch; ch++) {
          const gi = gr * nch + ch;
          const limit = bs.pos + this.part23[gi];
          this.decodeScalefactors(gi, ch, mpeg1, ms, iStereo);
          this.nz[ch] = this.huffman(g, ch * 576, gi, limit);
          bs.pos = limit;
        }
        let fusedMs = false;
        if (ms && nch === 2) {
          const n = Math.max(this.nz[0], this.nz[1]);
          this.nz[0] = this.nz[1] = n;
          // Both long: granuleSlice applies M/S while summing energy, saving a pass.
          fusedMs = !this.nShort[gr * 2] && !this.nShort[gr * 2 + 1];
          if (!fusedMs) {
            for (let i = 0; i < n; i++) {
              const l = g[i];
              const r = g[576 + i];
              g[i] = l + r;
              g[576 + i] = l - r;
            }
          }
        }
        out.push(this.granuleSlice(gr * nch, nch, fusedMs, frameTime + gr * dur + MP3_DELAY_SAMPLES / rate, dur));
      }
    }

    // L3_save_reservoir
    let p = (bs.pos + 7) >> 3;
    let remains = (bs.limit >> 3) - p;
    if (remains > MAX_RESERVOIR) {
      p += remains - MAX_RESERVOIR;
      remains = MAX_RESERVOIR;
    }
    if (remains > 0) this.reserv.set(main.subarray(p, p + remains), 0);
    this.reservLen = remains > 0 ? remains : 0;
  }

  private granuleSlice(gi0: number, nch: number, fusedMs: boolean, at: number, dur: number): Slice {
    const g = this.grbuf;
    const lineE = this.lineE;
    let sum0 = 0;
    let sum1 = 0;
    if (fusedMs) {
      const n = this.nz[0];
      for (let i = 0; i < n; i++) {
        const m = g[i];
        const s = g[576 + i];
        const l = m + s;
        const r = m - s;
        const el = l * l;
        const er = r * r;
        sum0 += el;
        sum1 += er;
        lineE[i] = el + er;
      }
      lineE.fill(0, n);
    } else {
      lineE.fill(0);
      sum0 = this.channelEnergy(gi0, 0);
      if (nch === 2) sum1 = this.channelEnergy(gi0 + 1, 576);
    }
    const map = this.bandMap as BandMap;
    const bandE = this.bandE;
    const nb = this.bandCount;
    bandE.fill(0, 0, nb);
    const ml = map.line;
    const mb = map.band;
    const mw = map.weight;
    for (let t = 0, c = map.count; t < c; t++) bandE[mb[t]] += lineE[ml[t]] * mw[t];
    const bands = new Float32Array(nb);
    const scale = MP3_POWER / nch;
    for (let j = 0; j < nb; j++) bands[j] = db(bandE[j] * scale);
    const l0 = db(sum0 * MP3_POWER);
    return { at, duration: dur, level: [l0, nch === 2 ? db(sum1 * MP3_POWER) : l0], bands };
  }

  /** Adds one channel's line energies to lineE in frequency order; returns their sum. */
  private channelEnergy(gi: number, off: number): number {
    const g = this.grbuf;
    const lineE = this.lineE;
    const n = this.nz[off ? 1 : 0];
    let sum = 0;
    if (!this.nShort[gi]) {
      for (let i = 0; i < n; i++) {
        const v = g[off + i];
        const e = v * v;
        sum += e;
        lineE[i] += e;
      }
      return sum;
    }
    // Short MDCTs (12 points) carry 3x the energy per line of the 36-point long MDCT.
    const perm = this.reorderTable(gi);
    let longEnd = 0;
    for (let i = 0, o = this.srIdx * 40; i < this.nLong[gi]; i++) longEnd += SCF_MIXED[o + i];
    if (longEnd > n) longEnd = n;
    for (let i = 0; i < longEnd; i++) {
      const v = g[off + i];
      const e = v * v;
      sum += e;
      lineE[i] += e;
    }
    for (let i = longEnd; i < n; i++) {
      const v = g[off + i];
      const e = v * v * (1 / 3);
      sum += e;
      lineE[perm[i]] += e;
    }
    return sum;
  }

  private reorderTable(gi: number): Uint16Array {
    const key = this.srIdx * 3 + this.sfbKind[gi];
    let t = this.reorder[key];
    if (!t) {
      const kind = this.sfbKind[gi];
      t = buildReorder(kind === 2 ? SCF_MIXED : SCF_SHORT, this.srIdx * 40, this.nLong[gi]);
      this.reorder[key] = t;
    }
    return t;
  }

  /** L3_read_side_info. Returns main_data_begin, or -1 for an invalid frame. */
  private readSideInfo(bs: Bits, h1: number, h2: number, h3: number): number {
    const mpeg1 = (h1 & 8) !== 0;
    const mono = (h3 & 0xc0) === 0xc0;
    let grCount = mono ? 1 : 2;
    let srIdx = ((h2 >> 2) & 3) + (((h1 >> 3) & 1) + ((h1 >> 4) & 1)) * 3;
    if (srIdx !== 0) srIdx--;
    this.srIdx = srIdx;
    let mdb: number;
    let scfsi = 0;
    if (mpeg1) {
      grCount *= 2;
      mdb = bs.get(9);
      // Unlike minimp3, drop the private bits so they cannot leak into granule 0's scfsi.
      scfsi = bs.get(7 + grCount) & (mono ? 0x0f : 0xff);
    } else {
      mdb = bs.get(8 + grCount) >> grCount;
    }
    let part23Sum = 0;
    for (let gi = 0; gi < grCount; gi++) {
      if (mono) scfsi <<= 4;
      const p23 = bs.get(12);
      this.part23[gi] = p23;
      part23Sum += p23;
      const bv = bs.get(9);
      if (bv > 288) return -1;
      this.bigValues[gi] = bv;
      this.globalGain[gi] = bs.get(8);
      this.sfCompress[gi] = bs.get(mpeg1 ? 4 : 9);
      this.sfbKind[gi] = 0;
      this.nLong[gi] = 22;
      this.nShort[gi] = 0;
      let tables: number;
      if (bs.get(1)) {
        const bt = bs.get(2);
        if (!bt) return -1;
        const mx = bs.get(1);
        this.regionCount[gi * 3] = 7;
        this.regionCount[gi * 3 + 1] = 255;
        if (bt === 2) {
          scfsi &= 0x0f0f;
          if (!mx) {
            this.regionCount[gi * 3] = 8;
            this.sfbKind[gi] = 1;
            this.nLong[gi] = 0;
            this.nShort[gi] = 39;
          } else {
            this.sfbKind[gi] = 2;
            this.nLong[gi] = mpeg1 ? 8 : 6;
            this.nShort[gi] = 30;
          }
        }
        tables = bs.get(10) << 5;
        this.subblockGain[gi * 3] = bs.get(3);
        this.subblockGain[gi * 3 + 1] = bs.get(3);
        this.subblockGain[gi * 3 + 2] = bs.get(3);
      } else {
        tables = bs.get(15);
        this.regionCount[gi * 3] = bs.get(4);
        this.regionCount[gi * 3 + 1] = bs.get(3);
        this.regionCount[gi * 3 + 2] = 255;
      }
      this.tableSel[gi * 3] = tables >> 10;
      this.tableSel[gi * 3 + 1] = (tables >> 5) & 31;
      this.tableSel[gi * 3 + 2] = tables & 31;
      this.preflag[gi] = mpeg1 ? bs.get(1) : this.sfCompress[gi] >= 500 ? 1 : 0;
      this.sfScale[gi] = bs.get(1);
      this.count1Table[gi] = bs.get(1);
      this.scfsi[gi] = (scfsi >> 12) & 15;
      scfsi <<= 4;
    }
    if (part23Sum + bs.pos > bs.limit + mdb * 8) return -1;
    return mdb;
  }

  /** L3_read_scalefactors + L3_decode_scalefactors: fills this.scf with per-band gains. */
  private decodeScalefactors(gi: number, ch: number, mpeg1: boolean, ms: boolean, iStereo: boolean): void {
    const bs = this.bs;
    const nLong = this.nLong[gi];
    const nShort = this.nShort[gi];
    const size = this.scfSize;
    const iscf = this.iscf;
    const ist = this.istPos;
    const scfShift = this.sfScale[gi] + 1;
    let part = ((nShort ? 1 : 0) + (nLong ? 0 : 1)) * 28;
    let scfsi = this.scfsi[gi];
    if (mpeg1) {
      const p = SCFC_DECODE[this.sfCompress[gi]];
      size[0] = size[1] = p >> 2;
      size[2] = size[3] = p & 3;
    } else {
      const is = iStereo && ch ? 1 : 0;
      let sfc = this.sfCompress[gi] >> is;
      let k = is * 12;
      let modprod = 1;
      for (; sfc >= 0; sfc -= modprod, k += 4) {
        modprod = 1;
        for (let i = 3; i >= 0; i--) {
          size[i] = Math.floor(sfc / modprod) % SCF_MOD[k + i];
          modprod *= SCF_MOD[k + i];
        }
      }
      part += k;
      scfsi = -16;
    }

    // ist_pos keeps granule 0's scalefactors for scfsi reuse in granule 1.
    const io = ch * 40;
    let o = 0;
    for (let i = 0; i < 4; i++, scfsi *= 2) {
      const cnt = SCF_PARTITIONS[part + i];
      if (!cnt) break;
      if (scfsi & 8) {
        for (let k = 0; k < cnt; k++) iscf[o + k] = ist[io + o + k];
      } else {
        const bits = size[i];
        if (!bits) {
          for (let k = 0; k < cnt; k++) iscf[o + k] = ist[io + o + k] = 0;
        } else {
          const maxScf = scfsi < 0 ? (1 << bits) - 1 : -1;
          for (let k = 0; k < cnt; k++) {
            const s = bs.get(bits);
            ist[io + o + k] = s === maxScf ? 255 : s;
            iscf[o + k] = s;
          }
        }
      }
      o += cnt;
    }
    iscf[o] = iscf[o + 1] = iscf[o + 2] = 0;

    const nBands = nLong + nShort;
    if (nShort) {
      const sh = 3 - scfShift;
      const g0 = this.subblockGain[gi * 3] << sh;
      const g1 = this.subblockGain[gi * 3 + 1] << sh;
      const g2 = this.subblockGain[gi * 3 + 2] << sh;
      for (let i = 0; i < nShort; i += 3) {
        iscf[nLong + i] += g0;
        iscf[nLong + i + 1] += g1;
        iscf[nLong + i + 2] += g2;
      }
    } else if (this.preflag[gi]) {
      for (let i = 0; i < 10; i++) iscf[11 + i] += PREAMP[i];
    }
    // minimp3: gain_exp = global_gain - 4 - 210 (- 2 for M/S, i.e. the 1/sqrt(2) of M/S).
    const gain = Math.pow(2, (this.globalGain[gi] - 214 - (ms ? 2 : 0)) / 4);
    const scf = this.scf;
    for (let i = 0; i < nBands; i++) scf[i] = gain * POW2Q[iscf[i] << scfShift];
  }

  /** L3_huffman: decodes and requantizes one granule/channel. Returns the end of the non-zero region. */
  private huffman(dst: Float32Array, d0: number, gi: number, limit: number): number {
    const buf = this.main;
    const tabs = HUFF_TABS;
    const pow43 = POW43;
    const scf = this.scf;
    const kind = this.sfbKind[gi];
    const sfb = kind === 0 ? SCF_LONG : kind === 1 ? SCF_SHORT : SCF_MIXED;
    let si = this.srIdx * (kind === 0 ? 23 : 40);
    let sc = 0;
    let one = 0;
    let ireg = 0;
    let bigValCnt = this.bigValues[gi];
    const pos = this.bs.pos;
    let p = pos >> 3;
    // 32-bit window kept as int32: `cache < 0` is the next bit, `>>>` peeks.
    let cache = ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) << (pos & 7);
    let sh = (pos & 7) - 8;
    p += 4;
    let d = d0;
    let np = 0;

    while (bigValCnt > 0) {
      const tabNum = this.tableSel[gi * 3 + ireg];
      let sfbCnt = this.regionCount[gi * 3 + ireg];
      ireg++;
      const cb = HUFF_TABINDEX[tabNum];
      const linbits = LINBITS[tabNum];
      do {
        np = sfb[si++] >> 1;
        if (!np) {
          // Ran off the band table (corrupt side info); minimp3 would loop forever here.
          bigValCnt = 0;
          break;
        }
        let pairs = bigValCnt < np ? bigValCnt : np;
        one = scf[sc++];
        do {
          let w = 5;
          let leaf = tabs[cb + (cache >>> 27)];
          while (leaf < 0) {
            cache <<= w;
            sh += w;
            w = leaf & 7;
            leaf = tabs[cb + (cache >>> (32 - w)) - (leaf >> 3)];
          }
          const cl = leaf >> 8;
          cache <<= cl;
          sh += cl;
          for (let j = 0; j < 2; j++, d++, leaf >>= 4) {
            let lsb = leaf & 15;
            if (lsb === 15 && linbits) {
              lsb += cache >>> (32 - linbits);
              cache <<= linbits;
              sh += linbits;
              while (sh >= 0) {
                cache |= buf[p++] << sh;
                sh -= 8;
              }
            }
            if (lsb) {
              const v = pow43[lsb] * one;
              dst[d] = cache < 0 ? -v : v;
              cache <<= 1;
              sh++;
            }
          }
          while (sh >= 0) {
            cache |= buf[p++] << sh;
            sh -= 8;
          }
        } while (--pairs > 0);
      } while ((bigValCnt -= np) > 0 && --sfbCnt >= 0);
    }

    const c1 = this.count1Table[gi] ? HUFF_TAB33 : HUFF_TAB32;
    const dEnd = d0 + 576;
    for (np = 1 - bigValCnt; d < dEnd; d += 4) {
      let leaf = c1[cache >>> 28];
      if (!(leaf & 8)) leaf = c1[(leaf >> 3) + ((cache << 4) >>> (32 - (leaf & 3)))];
      cache <<= leaf & 7;
      sh += leaf & 7;
      if (p * 8 - 24 + sh > limit) break;
      if (!--np) {
        np = sfb[si++] >> 1;
        if (!np) break;
        one = scf[sc++];
      }
      if (leaf & 128) {
        dst[d] = cache < 0 ? -one : one;
        cache <<= 1;
        sh++;
      }
      if (leaf & 64) {
        dst[d + 1] = cache < 0 ? -one : one;
        cache <<= 1;
        sh++;
      }
      if (!--np) {
        np = sfb[si++] >> 1;
        if (!np) {
          d += 2;
          break;
        }
        one = scf[sc++];
      }
      if (leaf & 32) {
        dst[d + 2] = cache < 0 ? -one : one;
        cache <<= 1;
        sh++;
      }
      if (leaf & 16) {
        dst[d + 3] = cache < 0 ? -one : one;
        cache <<= 1;
        sh++;
      }
      while (sh >= 0) {
        cache |= buf[p++] << sh;
        sh -= 8;
      }
    }
    const n = d - d0;
    return n > 576 ? 576 : n;
  }

  private setFormat(codec: "mp3" | "aac", sampleRate: number, channels: number, bitrate: number | null): void {
    const f = this.fmt;
    if (f && f.codec === codec && f.sampleRate === sampleRate && f.channels === channels && f.bitrate === bitrate) return;
    this.fmt = { codec, sampleRate, channels, bitrate };
  }
}

function mp3Valid(b1: number, b2: number): boolean {
  // Layer III only; MPEG-2.5 (sync 0xFFE) is allowed, free format (bitrate 0) is not.
  return ((b1 & 0xf0) === 0xf0 || (b1 & 0xfe) === 0xe2) && b2 >> 4 !== 15 && b2 >> 4 !== 0 && ((b2 >> 2) & 3) !== 3;
}

function mp3Rate(b1: number, b2: number): number {
  return MP3_RATE[(b2 >> 2) & 3] >> (b1 & 8 ? 0 : 1) >> (b1 & 0x10 ? 0 : 1);
}

function mp3Length(b1: number, b2: number): number {
  if ((b1 & 0xe6) !== 0xe2 || !mp3Valid(b1, b2)) return -1;
  const mpeg1 = (b1 & 8) !== 0;
  const kbps = MP3_BITRATE[mpeg1 ? 1 : 0][b2 >> 4];
  return Math.floor(((mpeg1 ? 1152 : 576) * kbps * 125) / mp3Rate(b1, b2)) + ((b2 >> 1) & 1);
}

function adtsLength(b: Uint8Array, p: number): number {
  if ((b[p + 1] & 0xf6) !== 0xf0 || ((b[p + 2] >> 2) & 15) > 12) return -1;
  const len = ((b[p + 3] & 3) << 11) | (b[p + 4] << 3) | (b[p + 5] >> 5);
  const min = b[p + 1] & 1 ? 7 : 9;
  return len > min ? len : -1;
}

function headersMatch(kind: number, a1: number, a2: number, b1: number, b2: number): boolean {
  if (kind === 2) {
    // ID, layer, protection; profile, sampling index, channel config high bit.
    return (a1 & 0xff) === (b1 & 0xff) && ((a2 ^ b2) & 0xfd) === 0;
  }
  // minimp3's hdr_compare: version and layer, then sample rate.
  return ((a1 ^ b1) & 0xfe) === 0 && ((a2 ^ b2) & 0x0c) === 0 && mp3Valid(b1, b2);
}

function id3Size(b: Uint8Array, p: number): number {
  const ver = b[p + 3];
  if (ver < 2 || ver > 4 || b[p + 4] === 0xff || (b[p + 5] & 0x0f) !== 0) return 0;
  if ((b[p + 6] | b[p + 7] | b[p + 8] | b[p + 9]) & 0x80) return 0;
  const size = (b[p + 6] << 21) | (b[p + 7] << 14) | (b[p + 8] << 7) | b[p + 9];
  return 10 + size + (b[p + 5] & 0x10 ? 10 : 0);
}

/** Reads global_gain of the first SCE/LFE/CPE in an ADTS raw_data_block; -1 if not reachable. */
function adtsGlobalGain(bs: Bits): number {
  for (let guard = 0; guard < 8; guard++) {
    if (bs.pos + 16 > bs.limit) return -1;
    const id = bs.get(3);
    if (id === 0 || id === 3) {
      bs.get(4);
      return bs.get(8);
    }
    if (id === 1) {
      bs.get(4);
      if (bs.get(1)) {
        // common_window: ics_info, then ms_mask before the first channel's global_gain.
        bs.get(1);
        const seq = bs.get(2);
        bs.get(1);
        let maxSfb: number;
        let groups = 1;
        if (seq === 2) {
          maxSfb = bs.get(4);
          const grouping = bs.get(7);
          for (let i = 0; i < 7; i++) if (!((grouping >> i) & 1)) groups++;
        } else {
          maxSfb = bs.get(6);
          if (bs.get(1)) return -1; // predictor data (AAC Main/LTP): not worth parsing
        }
        const msMask = bs.get(2);
        if (msMask === 1) bs.pos += groups * maxSfb;
      }
      return bs.pos + 8 > bs.limit ? -1 : bs.get(8);
    }
    if (id === 4) {
      bs.get(4);
      const align = bs.get(1);
      let cnt = bs.get(8);
      if (cnt === 255) cnt += bs.get(8);
      if (align) bs.pos = (bs.pos + 7) & ~7;
      bs.pos += cnt * 8;
      continue;
    }
    if (id === 6) {
      let cnt = bs.get(4);
      if (cnt === 15) cnt += bs.get(8) - 1;
      bs.pos += cnt * 8;
      continue;
    }
    return -1;
  }
  return -1;
}
