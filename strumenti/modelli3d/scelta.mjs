// Modelli 3D scelti per il tavolo (blocco 15): da quale pacchetto arrivano e come entrano nel gioco.
// Pacchetti (licenza CC0): Quaternius «Fantasy Props MegaKit» (fp) e «Stylized Nature MegaKit» (sn),
// i file sorgente stanno nel deposito privato modelli-3d (cartelle fantasy-props e stylized-nature).
//
// Ogni riga: [file sorgente, pacchetto, categoria, nome, opzioni]
// opzioni:
//   h / w   altezza / larghezza voluta in metri (il modello viene scalato); senza = misura originale
//   pass    1 = non blocca il passaggio (oggetti piccoli, fiori, sentieri, cose appese ai muri)
//   foot    ingombro a terra in metri [x, z] al posto di quello del modello (es. il tronco di un albero)
//   tonda   ingombro rotondo
//   fronte  ha un lato frontale (freccia in 2D, pallino di rotazione davanti)
//   y       altezza da terra in metri (oggetti appesi: lanterne, mensole, lampadari)
//   fine    1 = aggancio a un quarto di casella anche se blocca (sedie, sgabelli, panche: si accostano ai tavoli)
//   muro    1 = si attacca al muro: il retro va sul bordo della casella (gli oggetti appesi lo fanno sempre)
//   sopra   1 = oggetto piccolo che si appoggia sui mobili (se cade su un tavolo sale alla sua altezza)
export const SCELTA = [
  // --- piante e alberi
  ['CommonTree_1', 'sn', 'piante', 'Quercia', { h: 7, foot: [1.2, 1.2], tonda: 1 }],
  ['CommonTree_2', 'sn', 'piante', 'Quercia 2', { h: 7, foot: [1.2, 1.2], tonda: 1 }],
  ['CommonTree_3', 'sn', 'piante', 'Quercia 3', { h: 8, foot: [1.2, 1.2], tonda: 1 }],
  ['CommonTree_4', 'sn', 'piante', 'Latifoglia', { h: 8, foot: [1.2, 1.2], tonda: 1 }],
  ['CommonTree_5', 'sn', 'piante', 'Latifoglia 2', { h: 7, foot: [1.2, 1.2], tonda: 1 }],
  ['Pine_1', 'sn', 'piante', 'Pino', { h: 8, foot: [1.2, 1.2], tonda: 1 }],
  ['Pine_2', 'sn', 'piante', 'Pino 2', { h: 8, foot: [1.2, 1.2], tonda: 1 }],
  ['Pine_3', 'sn', 'piante', 'Pino 3', { h: 8, foot: [1.2, 1.2], tonda: 1 }],
  ['Pine_5', 'sn', 'piante', 'Pino alto', { h: 10, foot: [1.2, 1.2], tonda: 1 }],
  ['DeadTree_1', 'sn', 'piante', 'Albero morto', { h: 6, foot: [1.2, 1.2], tonda: 1 }],
  ['DeadTree_2', 'sn', 'piante', 'Albero morto 2', { h: 7, foot: [1.2, 1.2], tonda: 1 }],
  ['DeadTree_3', 'sn', 'piante', 'Albero morto 3', { h: 8, foot: [1.2, 1.2], tonda: 1 }],
  ['DeadTree_4', 'sn', 'piante', 'Albero morto 4', { h: 7, foot: [1.2, 1.2], tonda: 1 }],
  ['TwistedTree_1', 'sn', 'piante', 'Albero contorto', { h: 6.5, foot: [1.2, 1.2], tonda: 1 }],
  ['TwistedTree_2', 'sn', 'piante', 'Albero contorto 2', { h: 7, foot: [1.2, 1.2], tonda: 1 }],
  ['TwistedTree_3', 'sn', 'piante', 'Albero contorto 3', { h: 6.5, foot: [1.2, 1.2], tonda: 1 }],
  ['Bush_Common', 'sn', 'piante', 'Cespuglio', { h: 1.2, tonda: 1 }],
  ['Bush_Common_Flowers', 'sn', 'piante', 'Cespuglio fiorito', { h: 1.2, tonda: 1 }],
  ['Plant_1_Big', 'sn', 'piante', 'Pianta', { h: 1, pass: 1, tonda: 1 }],
  ['Plant_7_Big', 'sn', 'piante', 'Pianta larga', { w: 1.2, pass: 1, tonda: 1 }],
  ['Flower_3_Group', 'sn', 'piante', 'Fiori', { h: .6, pass: 1, tonda: 1 }],
  ['Flower_4_Group', 'sn', 'piante', 'Fiori 2', { h: .6, pass: 1, tonda: 1 }],
  ['Mushroom_Common', 'sn', 'piante', 'Funghi', { h: .3, pass: 1, tonda: 1 }],
  ['Mushroom_Laetiporus', 'sn', 'piante', 'Fungo da tronco', { w: .6, pass: 1, tonda: 1 }],
  ['Grass_Common_Tall', 'sn', 'piante', 'Erba alta', { h: .7, pass: 1, tonda: 1 }],
  ['Grass_Wispy_Tall', 'sn', 'piante', 'Erba sottile', { h: .7, pass: 1, tonda: 1 }],
  ['Grass_Common_Short', 'sn', 'piante', 'Erba bassa', { h: .4, pass: 1, tonda: 1 }],
  ['Clover_1', 'sn', 'piante', 'Trifoglio', { h: .3, pass: 1, tonda: 1 }],
  // --- pietre e rocce
  ['Rock_Medium_1', 'sn', 'pietre', 'Masso', { h: 1.4, tonda: 1 }],
  ['Rock_Medium_2', 'sn', 'pietre', 'Masso 2', { h: 1.2, tonda: 1 }],
  ['Rock_Medium_3', 'sn', 'pietre', 'Masso 3', { h: 1.6, tonda: 1 }],
  ['Pebble_Round_1', 'sn', 'pietre', 'Lastra di pietra', { w: 1.3, pass: 1, tonda: 1 }],
  ['Pebble_Round_3', 'sn', 'pietre', 'Lastra di pietra 2', { w: 1.3, pass: 1, tonda: 1 }],
  ['Pebble_Square_1', 'sn', 'pietre', 'Blocco di pietra', { w: 1.2 }],
  ['Pebble_Square_3', 'sn', 'pietre', 'Blocco di pietra 2', { w: 1.2 }],
  ['RockPath_Round_Wide', 'sn', 'pietre', 'Sentiero di pietre', { w: 1.5, pass: 1 }],
  ['RockPath_Round_Thin', 'sn', 'pietre', 'Sentiero stretto', { w: 1.05, pass: 1 }],
  ['RockPath_Square_Wide', 'sn', 'pietre', 'Lastricato', { w: 1.5, pass: 1 }],
  ['Vase_Rubble_Medium', 'fp', 'pietre', 'Cocci', { pass: 1, sopra: 1 }],
  // --- mobili
  ['Bench', 'fp', 'mobili', 'Panca', { fine: 1 }],
  ['Bed_Twin1', 'fp', 'mobili', 'Letto', { fronte: 1, muro: 1 }],
  ['Bed_Twin2', 'fp', 'mobili', 'Letto 2', { fronte: 1, muro: 1 }],
  ['Bookcase_2', 'fp', 'mobili', 'Libreria', { fronte: 1, muro: 1 }],
  ['Cabinet', 'fp', 'mobili', 'Credenza', { fronte: 1, muro: 1 }],
  ['Nightstand_Shelf', 'fp', 'mobili', 'Comodino', { fronte: 1, muro: 1 }],
  ['Table_Large', 'fp', 'mobili', 'Tavolo', {}],
  ['Chair_1', 'fp', 'mobili', 'Sedia', { fronte: 1, fine: 1 }],
  ['Stool', 'fp', 'mobili', 'Sgabello', { tonda: 1, fine: 1 }],
  ['Workbench', 'fp', 'mobili', 'Banco da lavoro', { fronte: 1, muro: 1 }],
  ['Workbench_Drawers', 'fp', 'mobili', 'Cassettina', { pass: 1, sopra: 1, fronte: 1 }],
  ['BookStand', 'fp', 'mobili', 'Leggio', { fronte: 1 }],
  ['WeaponStand', 'fp', 'mobili', 'Rastrelliera d\'armi', { fronte: 1, muro: 1 }],
  ['Stall_Empty', 'fp', 'mobili', 'Bancarella', { fronte: 1 }],
  ['Stall_Cart_Empty', 'fp', 'mobili', 'Carretto', { fronte: 1 }],
  ['Anvil', 'fp', 'mobili', 'Incudine', {}],
  ['Anvil_Log', 'fp', 'mobili', 'Incudine sul ceppo', { tonda: 1 }],
  ['Cauldron', 'fp', 'mobili', 'Calderone', { tonda: 1 }],
  ['Dummy', 'fp', 'mobili', 'Manichino', { fronte: 1 }],
  ['Whetstone', 'fp', 'mobili', 'Mola', {}],
  ['Shelf_Arch', 'fp', 'mobili', 'Scaffale ad arco', { fronte: 1, muro: 1 }],
  ['Shelf_Simple', 'fp', 'mobili', 'Mensola', { pass: 1, y: 1.4, fronte: 1 }],
  ['Shelf_Small_Bottles', 'fp', 'mobili', 'Mensola con bottiglie', { pass: 1, y: 1.2, fronte: 1 }],
  ['Peg_Rack', 'fp', 'mobili', 'Attaccapanni', { pass: 1, y: 1.5, fronte: 1 }],
  ['Barrel_Holder', 'fp', 'mobili', 'Portabotti', { fronte: 1, muro: 1 }],
  // --- contenitori
  ['Chest_Wood', 'fp', 'contenitori', 'Forziere', { fronte: 1 }],
  ['Barrel', 'fp', 'contenitori', 'Barile', { tonda: 1 }],
  ['Barrel_Apples', 'fp', 'contenitori', 'Barile di mele', { tonda: 1 }],
  ['Crate_Wooden', 'fp', 'contenitori', 'Cassa', {}],
  ['Crate_Metal', 'fp', 'contenitori', 'Cassa di ferro', {}],
  ['FarmCrate_Apple', 'fp', 'contenitori', 'Cassetta di mele', { pass: 1, sopra: 1 }],
  ['FarmCrate_Carrot', 'fp', 'contenitori', 'Cassetta di carote', { pass: 1, sopra: 1 }],
  ['FarmCrate_Empty', 'fp', 'contenitori', 'Cassetta vuota', { pass: 1, sopra: 1 }],
  ['Bag', 'fp', 'contenitori', 'Sacco', { pass: 1 }],
  ['Pouch_Large', 'fp', 'contenitori', 'Borsa', { pass: 1, sopra: 1 }],
  ['Pot_1', 'fp', 'contenitori', 'Pentola', { pass: 1, sopra: 1, tonda: 1 }],
  ['Vase_2', 'fp', 'contenitori', 'Vaso', { pass: 1, tonda: 1 }],
  ['Vase_4', 'fp', 'contenitori', 'Anfora', { pass: 1, sopra: 1, tonda: 1 }],
  ['Bucket_Wooden_1', 'fp', 'contenitori', 'Secchio', { pass: 1, sopra: 1, tonda: 1 }],
  ['Bucket_Metal', 'fp', 'contenitori', 'Secchio di ferro', { pass: 1, sopra: 1, tonda: 1 }],
  ['Cage_Small', 'fp', 'contenitori', 'Gabbia', {}],
  // --- statue e monumenti
  ['Banner_1', 'fp', 'statue', 'Stendardo rosso', { pass: 1, y: .3, fronte: 1 }],
  ['Banner_2', 'fp', 'statue', 'Stendardo blu', { pass: 1, y: .3, fronte: 1 }],
  // --- luci
  ['Chandelier', 'fp', 'luci', 'Lampadario', { pass: 1, y: 2.2, tonda: 1 }],
  ['CandleStick_Stand', 'fp', 'luci', 'Candelabro', { tonda: 1 }],
  ['CandleStick', 'fp', 'luci', 'Candeliere', { pass: 1, sopra: 1 }],
  ['CandleStick_Triple', 'fp', 'luci', 'Candeliere a tre bracci', { pass: 1, sopra: 1 }],
  ['Candle_1', 'fp', 'luci', 'Candela', { pass: 1, sopra: 1 }],
  ['Candle_2', 'fp', 'luci', 'Candela 2', { pass: 1, sopra: 1 }],
  ['Lantern_Wall', 'fp', 'luci', 'Lanterna', { pass: 1, y: .9, fronte: 1 }],
  ['Torch_Metal', 'fp', 'luci', 'Torcia', { pass: 1, y: 1.3, fronte: 1 }],
  // --- tesori e oggetti
  ['Coin', 'fp', 'oggetti', 'Moneta', { pass: 1, sopra: 1 }],
  ['Coin_Pile', 'fp', 'oggetti', 'Mucchio di monete', { pass: 1, sopra: 1 }],
  ['Coin_Pile_2', 'fp', 'oggetti', 'Mucchio di monete 2', { pass: 1, sopra: 1 }],
  ['Key_Gold', 'fp', 'oggetti', 'Chiave d\'oro', { pass: 1, sopra: 1 }],
  ['Key_Metal', 'fp', 'oggetti', 'Chiave', { pass: 1, sopra: 1 }],
  ['Potion_1', 'fp', 'oggetti', 'Pozione', { pass: 1, sopra: 1 }],
  ['Potion_2', 'fp', 'oggetti', 'Pozione 2', { pass: 1, sopra: 1 }],
  ['Potion_4', 'fp', 'oggetti', 'Pozione 3', { pass: 1, sopra: 1 }],
  ['Bottle_1', 'fp', 'oggetti', 'Bottiglia', { pass: 1, sopra: 1 }],
  ['SmallBottles_1', 'fp', 'oggetti', 'Boccette', { pass: 1, sopra: 1 }],
  ['Scroll_1', 'fp', 'oggetti', 'Pergamena', { pass: 1, sopra: 1 }],
  ['Scroll_2', 'fp', 'oggetti', 'Pergamena aperta', { pass: 1, sopra: 1 }],
  ['Book_5', 'fp', 'oggetti', 'Libro', { pass: 1, sopra: 1 }],
  ['Book_Stack_1', 'fp', 'oggetti', 'Libri', { pass: 1, sopra: 1 }],
  ['BookGroup_Medium_1', 'fp', 'oggetti', 'Libri in fila', { pass: 1, sopra: 1 }],
  ['Chalice', 'fp', 'oggetti', 'Calice', { pass: 1, sopra: 1 }],
  ['Mug', 'fp', 'oggetti', 'Boccale', { pass: 1, sopra: 1 }],
  ['Table_Plate', 'fp', 'oggetti', 'Piatto', { pass: 1, sopra: 1 }],
  ['Sword_Bronze', 'fp', 'oggetti', 'Spada', { pass: 1, sopra: 1 }],
  ['Axe_Bronze', 'fp', 'oggetti', 'Ascia', { pass: 1, sopra: 1 }],
  ['Pickaxe_Bronze', 'fp', 'oggetti', 'Piccone', { pass: 1, sopra: 1 }],
  ['Shield_Wooden', 'fp', 'oggetti', 'Scudo', { pass: 1, sopra: 1 }],
  ['Rope_1', 'fp', 'oggetti', 'Corda', { pass: 1, sopra: 1 }],
  ['Chain_Coil', 'fp', 'oggetti', 'Catena', { pass: 1, sopra: 1 }],
  ['Carrot', 'fp', 'oggetti', 'Carota', { pass: 1, sopra: 1 }],
];

// vecchi oggetti fatti a mano che ora diventano un modello (le scene già fatte si aggiornano da sole).
// tavolo, sedia, libreria, letto, forziere, cassa, barile, pino, cespuglio e masso hanno lo stesso nome del modello nuovo
// e lo diventano senza bisogno di altro; qui solo i nomi che cambiano.
export const SOSTITUTI = { albero: 'quercia', roccia: 'masso_2', sassi: 'lastra_di_pietra' };
