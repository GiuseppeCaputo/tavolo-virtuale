#!/usr/bin/env python3
# Origini e classi per la creazione guidata del personaggio, dall'SRD 5.2.1 ufficiale in italiano
# (Wizards of the Coast, licenza CC BY 4.0, pagine 93-99 e "Tratti" di ogni classe). Scritto a mano dal PDF.
# Uso: python3 strumenti/origini/origini.py  →  public/data/origini_it.json
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'data', 'origini_it.json')

T = lambda n, d: {'n': n, 'd': d}
SPECIE = [
  {'n': 'Dragonide', 'taglia': ['Media'], 'vel': 9, 'scuro': 18,
   'tratti': [T('Discendenza draconica', 'Discende da un progenitore draconico: il tipo di drago decide il danno del Soffio e la resistenza.'),
              T('Soffio', "Quando fa l'azione di Attacco può sostituire un attacco con un cono di 4,5 m o una linea di 9×1,5 m: TS su Destrezza (CD 8 + mod. Cos + competenza), 1d10 danni (2d10 al 5°, 3d10 all'11°, 4d10 al 17°), metà se riesce. Usi pari al bonus di competenza, riposo lungo."),
              T('Resistenza ai danni', 'Resistenza al tipo di danno della discendenza draconica.'),
              T('Scurovisione', '18 metri.'),
              T('Volo draconico', "Dal 5° livello, azione bonus: ali spettrali per 10 minuti, velocità di volo pari alla velocità. Una volta per riposo lungo.")],
   'scelta': {'n': 'Antenato draconico', 'campo': 'tipo di danno', 'opz': [['Argento', 'freddo'], ['Bianco', 'freddo'], ['Blu', 'fulmine'], ['Bronzo', 'fulmine'], ['Nero', 'acido'], ['Oro', 'fuoco'], ['Ottone', 'fuoco'], ['Rame', 'acido'], ['Rosso', 'fuoco'], ['Verde', 'veleno']]},
   'res': [{'k': 'soffio', 'n': 'Soffio', 'mx': 'prof', 'rest': 'long'}]},
  {'n': 'Elfo', 'taglia': ['Media'], 'vel': 9, 'scuro': 18,
   'tratti': [T('Scurovisione', '18 metri (36 per i drow).'),
              T('Lignaggio elfico', "Al 3° e al 5° livello impara l'incantesimo del lignaggio, sempre preparato: una volta gratis per riposo lungo, o con gli slot. Caratteristica: Intelligenza, Saggezza o Carisma."),
              T('Retaggio fatato', 'Vantaggio ai TS per evitare o terminare la condizione affascinato.'),
              T('Sensi acuti', 'Competenza in Intuizione, Percezione o Sopravvivenza.'),
              T('Trance', 'Non dorme e la magia non può addormentarlo; riposo lungo in 4 ore di trance.')],
   'scelta': {'n': 'Lignaggio elfico', 'opz': [['Drow', 'Scurovisione 36 m; trucchetto luci danzanti (3°: luminescenza, 5°: oscurità)', {'scuro': 36, 'inc': ['Luci danzanti'], 'inc3': 'Luminescenza', 'inc5': 'Oscurità'}],
                                                 ['Elfo alto', 'Trucchetto prestidigitazione, cambiabile a ogni riposo lungo con un trucchetto da mago (3°: individuazione del magico, 5°: passo velato)', {'inc': ['Prestidigitazione'], 'inc3': 'Individuazione del magico', 'inc5': 'Passo velato'}],
                                                 ['Elfo dei boschi', 'Velocità 10,5 m; trucchetto artificio druidico (3°: passo veloce, 5°: passare senza tracce)', {'vel': 10.5, 'inc': ['Artificio druidico'], 'inc3': 'Passo veloce', 'inc5': 'Passare senza tracce'}]],
              'ab': True},
   'sk': {'n': 1, 'tra': ['intuizione', 'percezione', 'sopravvivenza'], 'da': 'Sensi acuti'}},
  {'n': 'Gnomo', 'taglia': ['Piccola'], 'vel': 9, 'scuro': 18,
   'tratti': [T('Astuzia gnomesca', 'Vantaggio ai TS su Intelligenza, Saggezza e Carisma.'),
              T('Lignaggio gnomesco', 'Caratteristica per gli incantesimi del lignaggio: Intelligenza, Saggezza o Carisma.'),
              T('Scurovisione', '18 metri.')],
   'scelta': {'n': 'Lignaggio gnomesco', 'opz': [['Gnomo delle foreste', "Trucchetto illusione minore; parlare con gli animali sempre preparato, gratis un numero di volte pari alla competenza (riposo lungo)", {'inc': ['Illusione minore', 'Parlare con gli animali']}],
                                                   ['Gnomo delle rocce', 'Trucchetti riparare e prestidigitazione; con 10 minuti crea piccoli congegni meccanici (fino a tre)', {'inc': ['Riparare', 'Prestidigitazione']}]],
              'ab': True}},
  {'n': 'Goliath', 'taglia': ['Media'], 'vel': 10.5, 'scuro': 0,
   'tratti': [T('Costituzione robusta', 'Vantaggio alle prove per non essere afferrato; capacità di trasporto di una taglia superiore.'),
              T('Discendenza gigantica', 'Un dono dei giganti a scelta, usi pari al bonus di competenza (riposo lungo).'),
              T('Forma Grande', 'Dal 5° livello, azione bonus: taglia Grande per 10 minuti, vantaggio alle prove di Forza, +3 m di velocità. Una volta per riposo lungo.')],
   'scelta': {'n': 'Discendenza gigantica', 'opz': [['Brivido gelante (gigante del gelo)', 'Colpendo con un attacco: +1d6 danni da freddo e −3 m di velocità al bersaglio'],
                                                      ['Forza della collina (gigante delle colline)', 'Colpendo una creatura Grande o più piccola: può farla cadere prona'],
                                                      ['Fuoco bruciante (gigante del fuoco)', 'Colpendo con un attacco: +1d10 danni da fuoco'],
                                                      ['Resistenza della pietra (gigante delle pietre)', 'Reazione quando subisce danni: riduce di 1d12 + mod. Cos'],
                                                      ['Salta-nuvole (gigante delle nuvole)', 'Azione bonus: teletrasporto fino a 9 m in uno spazio che vede'],
                                                      ['Tuono tempestoso (gigante delle tempeste)', 'Reazione quando subisce danni da una creatura entro 18 m: le infligge 1d8 danni da tuono']]},
   'res': [{'k': 'gigante', 'n': 'Discendenza gigantica', 'mx': 'prof', 'rest': 'long'}]},
  {'n': 'Halfling', 'taglia': ['Piccola'], 'vel': 9, 'scuro': 0,
   'tratti': [T('Agilità halfling', 'Può attraversare lo spazio di creature più grandi, senza fermarcisi.'),
              T('Coraggioso', 'Vantaggio ai TS per evitare o terminare la condizione spaventato.'),
              T('Fortuna', 'Con un 1 al d20 di una prova può ritirare il dado e tenere il nuovo risultato.'),
              T('Furtività innata', 'Può Nascondersi anche se oscurato solo da una creatura più grande di almeno una taglia.')]},
  {'n': 'Nano', 'taglia': ['Media'], 'vel': 9, 'scuro': 36, 'pfLv': 1,
   'tratti': [T('Esperto minatore', 'Azione bonus: percezione tellurica 18 m per 10 minuti, toccando pietra. Usi pari al bonus di competenza (riposo lungo).'),
              T('Resilienza nanica', 'Resistenza ai danni da veleno; vantaggio ai TS contro la condizione avvelenato.'),
              T('Robustezza nanica', '+1 punto ferita massimo per livello.'),
              T('Scurovisione', '36 metri.')]},
  {'n': 'Orco', 'taglia': ['Media'], 'vel': 9, 'scuro': 36,
   'tratti': [T('Scarica di adrenalina', 'Scatto come azione bonus e punti ferita temporanei pari al bonus di competenza. Usi pari al bonus di competenza (riposo breve o lungo).'),
              T('Resistenza implacabile', 'Quando scende a 0 PF senza morire sul colpo può restare a 1 PF. Una volta per riposo lungo.'),
              T('Scurovisione', '36 metri.')],
   'res': [{'k': 'adrenalina', 'n': 'Scarica di adrenalina', 'mx': 'prof', 'rest': 'short'}]},
  {'n': 'Tiefling', 'taglia': ['Media', 'Piccola'], 'vel': 9, 'scuro': 18,
   'tratti': [T('Retaggio immondo', "Resistenza e trucchetto del retaggio; al 3° e al 5° livello un incantesimo sempre preparato, una volta gratis per riposo lungo. Caratteristica: Intelligenza, Saggezza o Carisma."),
              T('Presenza ultraterrena', 'Conosce il trucchetto taumaturgia.'),
              T('Scurovisione', '18 metri.')],
   'scelta': {'n': 'Retaggio immondo', 'opz': [['Abissale', 'Resistenza al veleno; trucchetto spruzzo velenoso (3°: raggio di infermità, 5°: blocca persone)', {'res': 'veleno', 'inc': ['Spruzzo velenoso', 'Taumaturgia'], 'inc3': 'Raggio di infermità', 'inc5': 'Blocca persone'}],
                                                 ['Ctonio', 'Resistenza ai danni necrotici; trucchetto tocco gelido (3°: vita falsata, 5°: raggio di affaticamento)', {'res': 'necrotici', 'inc': ['Tocco gelido', 'Taumaturgia'], 'inc3': 'Vita falsata', 'inc5': 'Raggio di affaticamento'}],
                                                 ['Infernale', 'Resistenza al fuoco; trucchetto dardo di fuoco (3°: intimorire infernale, 5°: oscurità)', {'res': 'fuoco', 'inc': ['Dardo di fuoco', 'Taumaturgia'], 'inc3': 'Intimorire infernale', 'inc5': 'Oscurità'}]],
              'ab': True}},
  {'n': 'Umano', 'taglia': ['Media', 'Piccola'], 'vel': 9, 'scuro': 0,
   'tratti': [T('Intraprendente', 'Ispirazione eroica a ogni riposo lungo.'),
              T('Pluriabilità', "Competenza in un'abilità a scelta."),
              T('Versatile', 'Un talento Origini a scelta (consigliato: Abile).')],
   'sk': {'n': 1, 'tra': None, 'da': 'Pluriabilità'}, 'talento': True},
]
for s in SPECIE: s.setdefault('fonte', 'SRD')

BACKGROUND = [
  {'n': 'Accolito', 'car': ['int', 'sag', 'car'], 'talento': 'Iniziato alla magia', 'lista': 'chierico', 'sk': ['intuizione', 'religione'], 'str': 'Scorte da calligrafo',
   'eq': [['Scorte da calligrafo', 1], ['Libro (preghiere)', 1], ['Amuleto (simbolo sacro)', 1], ['Pergamena', 10], ['Tunica', 1]], 'mo': 8},
  {'n': 'Criminale', 'car': ['des', 'cos', 'int'], 'talento': 'Allerta', 'sk': ['rapidita', 'furtivita'], 'str': 'Arnesi da scasso',
   'eq': [['Pugnale', 2], ['Arnesi da scasso', 1], ['Piede di porco', 1], ['Borsa', 2], ['Abiti da viaggiatore', 1]], 'mo': 16},
  {'n': 'Sapiente', 'car': ['cos', 'int', 'sag'], 'talento': 'Iniziato alla magia', 'lista': 'mago', 'sk': ['arcano', 'storia'], 'str': 'Scorte da calligrafo',
   'eq': [['Bastone ferrato', 1], ['Scorte da calligrafo', 1], ['Libro (storia)', 1], ['Pergamena', 8], ['Tunica', 1]], 'mo': 8},
  {'n': 'Soldato', 'car': ['for', 'des', 'cos'], 'talento': 'Aggressore selvaggio', 'sk': ['atletica', 'intimidire'], 'str': 'Un tipo di gioco a scelta',
   'eq': [['Lancia', 1], ['Arco corto', 1], ['Frecce (20)', 1], ['Borsa del guaritore', 1], ['Faretra', 1], ['Abiti da viaggiatore', 1]], 'mo': 14},
]
for b in BACKGROUND: b['fonte'] = 'SRD'; b['oro'] = 50

TALENTI = [
  {'n': 'Abile', 'rip': True, 'd': 'Competenza in una combinazione di tre abilità o strumenti a scelta.', 'sk': 3},
  {'n': 'Aggressore selvaggio', 'd': "Una volta per turno, quando colpisce con un'arma, tira due volte i dadi dei danni dell'arma e tiene il risultato migliore."},
  {'n': 'Allerta', 'd': "Aggiunge il bonus di competenza all'iniziativa; subito dopo il tiro può scambiare il risultato con un alleato consenziente.", 'alert': True},
  {'n': 'Iniziato alla magia', 'rip': True, 'd': "Due trucchetti e un incantesimo di 1° livello dalla lista del chierico, del druido o del mago; l'incantesimo è sempre preparato e si lancia gratis una volta per riposo lungo. Caratteristica: Intelligenza, Saggezza o Carisma.", 'magia': True},
]
for t in TALENTI: t['fonte'] = 'SRD'

ALL = [s[0] for s in [['acrobazia'], ['addestrare'], ['arcano'], ['atletica'], ['furtivita'], ['indagare'], ['inganno'], ['intimidire'], ['intrattenere'], ['intuizione'], ['medicina'], ['natura'], ['percezione'], ['persuasione'], ['rapidita'], ['religione'], ['sopravvivenza'], ['storia']]]
P = lambda *a: list(a)
FULL_PREP = [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22]
HALF_PREP = [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15]
CL3 = lambda a, b, c: [a] * 3 + [b] * 6 + [c] * 11
CLASSI = {
  'Barbaro': {'prim': 'Forza', 'skN': 2, 'sk': ['addestrare', 'atletica', 'intimidire', 'natura', 'percezione', 'sopravvivenza'], 'armi': 'Armi semplici e da guerra', 'arm': 'Armature leggere e medie; scudi', 'str': '',
              'eq': [{'items': [['Ascia bipenne', 1], ['Ascia', 4], ['Dotazione da esploratore', 1]], 'mo': 15}, {'mo': 75}], 'acMode': 'barb', 'master': 2,
              'priv': [T('Ira', "Azione bonus: vantaggio alle prove e ai TS su Forza, danni bonus con le armi di Forza, resistenza a contundenti, perforanti e taglienti. Dura fino alla fine del turno successivo e si prolunga attaccando o forzando un TS."),
                       T('Difesa senza armatura', 'Senza armatura: CA = 10 + mod. Destrezza + mod. Costituzione (lo scudo vale).'),
                       T("Padronanza d'armi", "Usa le proprietà di padronanza di due tipi di armi semplici o da guerra da mischia (cambiabili a ogni riposo lungo).")]},
  'Bardo': {'prim': 'Carisma', 'skN': 3, 'sk': ALL, 'armi': 'Armi semplici', 'arm': 'Armature leggere', 'str': 'Tre strumenti musicali a scelta',
            'eq': [{'items': [['Armatura di cuoio', 1], ['Pugnale', 2], ['Strumento musicale (a scelta)', 1], ['Dotazione da intrattenitore', 1]], 'mo': 19}, {'mo': 90}],
            'trucchetti': CL3(2, 3, 4), 'prep': FULL_PREP, 'lista': 'bardo',
            'priv': [T('Ispirazione bardica', "Azione bonus: una creatura entro 18 m riceve un dado d6 da aggiungere a una prova con d20 entro un'ora. Usi pari al mod. di Carisma (riposo lungo)."),
                     T('Incantesimi', 'Incantatore completo, caratteristica Carisma.')]},
  'Chierico': {'prim': 'Saggezza', 'skN': 2, 'sk': ['intuizione', 'medicina', 'persuasione', 'religione', 'storia'], 'armi': 'Armi semplici', 'arm': 'Armature leggere e medie; scudi', 'str': '',
               'eq': [{'items': [['Giaco di maglia', 1], ['Scudo', 1], ['Mazza', 1], ['Amuleto (simbolo sacro)', 1], ['Dotazione da sacerdote', 1]], 'mo': 7}, {'mo': 110}],
               'trucchetti': CL3(3, 4, 5), 'prep': FULL_PREP, 'lista': 'chierico',
               'priv': [T('Incantesimi', 'Incantatore completo, caratteristica Saggezza.')],
               'scelte': [{'n': 'Ordine divino', 'opz': [['Protettore', 'Competenza nelle armi da guerra e nelle armature pesanti.', {'armi': 'Armi da guerra', 'arm': 'Armature pesanti'}],
                                                          ['Taumaturgo', 'Un trucchetto in più; bonus pari al mod. di Saggezza (min. +1) alle prove di Arcano e Religione.', {'trucchetti': 1}]]}]},
  'Druido': {'prim': 'Saggezza', 'skN': 2, 'sk': ['addestrare', 'arcano', 'intuizione', 'medicina', 'natura', 'percezione', 'religione', 'sopravvivenza'], 'armi': 'Armi semplici', 'arm': 'Armature leggere e scudi', 'str': 'Borsa da erborista',
             'eq': [{'items': [['Armatura di cuoio', 1], ['Scudo', 1], ['Falcetto', 1], ['Bastone di legno (focus druidico)', 1], ['Dotazione da esploratore', 1], ['Borsa da erborista', 1]], 'mo': 9}, {'mo': 50}],
             'trucchetti': CL3(2, 3, 4), 'prep': FULL_PREP, 'lista': 'druido',
             'priv': [T('Incantesimi', 'Incantatore completo, caratteristica Saggezza.'), T('Druidico', 'Conosce la lingua segreta dei druidi; parlare con gli animali sempre preparato.')],
             'scelte': [{'n': 'Ordine primordiale', 'opz': [['Mago', 'Un trucchetto in più; bonus pari al mod. di Saggezza (min. +1) alle prove di Arcano e Natura.', {'trucchetti': 1}],
                                                             ['Custode', 'Competenza nelle armi da guerra e nelle armature medie.', {'armi': 'Armi da guerra', 'arm': 'Armature medie'}]]}]},
  'Guerriero': {'prim': 'Forza o Destrezza', 'skN': 2, 'sk': ['acrobazia', 'addestrare', 'atletica', 'intimidire', 'intuizione', 'percezione', 'persuasione', 'sopravvivenza', 'storia'], 'armi': 'Armi semplici e da guerra', 'arm': 'Armature leggere, medie e pesanti; scudi', 'str': '',
                'eq': [{'items': [['Cotta di maglia', 1], ['Spadone', 1], ['Mazzafrusto', 1], ['Giavellotto', 8], ['Dotazione da avventuriero', 1]], 'mo': 4},
                       {'items': [['Armatura di cuoio borchiato', 1], ['Scimitarra', 1], ['Spada corta', 1], ['Arco lungo', 1], ['Frecce (20)', 1], ['Faretra', 1], ['Dotazione da avventuriero', 1]], 'mo': 11}, {'mo': 155}], 'master': 3,
                'priv': [T('Recuperare energie', 'Azione bonus: recupera 1d10 + livello da guerriero PF. 2 usi (uno torna col riposo breve, tutti col lungo).'),
                         T("Padronanza d'armi", 'Usa le proprietà di padronanza di tre tipi di armi semplici o da guerra (cambiabili a ogni riposo lungo).')],
                'scelte': [{'n': 'Stile di combattimento', 'opz': [['Combattere con armi possenti', 'Con armi da mischia a due mani o versatili impugnate a due mani, 1 e 2 ai dadi dei danni contano come 3.'],
                                                                   ['Combattere con due armi', "Aggiunge il modificatore ai danni dell'attacco extra con l'arma leggera."],
                                                                   ['Difesa', '+1 alla CA indossando un\'armatura.', {'acx': 1}],
                                                                   ['Tiro', '+2 ai tiri per colpire con le armi a distanza.']]}]},
  'Ladro': {'prim': 'Destrezza', 'skN': 4, 'sk': ['acrobazia', 'atletica', 'furtivita', 'indagare', 'inganno', 'intimidire', 'intuizione', 'percezione', 'persuasione', 'rapidita'], 'armi': 'Armi semplici e armi da guerra con la proprietà accurata o leggera', 'arm': 'Armature leggere', 'str': 'Arnesi da scasso',
            'eq': [{'items': [['Armatura di cuoio', 1], ['Pugnale', 2], ['Spada corta', 1], ['Arco corto', 1], ['Frecce (20)', 1], ['Faretra', 1], ['Arnesi da scasso', 1], ['Dotazione da scassinatore', 1]], 'mo': 8}, {'mo': 100}], 'master': 2, 'maestria': 2,
            'priv': [T('Maestria', 'Bonus di competenza raddoppiato in due abilità in cui ha competenza.'),
                     T('Attacco furtivo', "Una volta per turno +1d6 danni con un'arma accurata o a distanza, se ha vantaggio o un alleato è entro 1,5 m dal bersaglio."),
                     T('Gergo ladresco', 'Conosce il linguaggio segreto dei ladri e una lingua in più.'),
                     T("Padronanza d'armi", 'Usa le proprietà di padronanza di due tipi di armi (cambiabili a ogni riposo lungo).')]},
  'Mago': {'prim': 'Intelligenza', 'skN': 2, 'sk': ['arcano', 'indagare', 'intuizione', 'medicina', 'natura', 'religione', 'storia'], 'armi': 'Armi semplici', 'arm': '', 'str': '',
           'eq': [{'items': [['Pugnale', 2], ['Bastone (focus arcano)', 1], ['Veste', 1], ['Libro degli incantesimi', 1], ['Dotazione da studioso', 1]], 'mo': 5}, {'mo': 55}],
           'trucchetti': CL3(3, 4, 5), 'prep': [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25], 'lista': 'mago',
           'priv': [T('Incantesimi', 'Incantatore completo, caratteristica Intelligenza; libro degli incantesimi con sei incantesimi di 1° livello.'),
                    T('Adepto dei rituali', 'Può lanciare come rituale qualsiasi incantesimo rituale del suo libro, anche non preparato.'),
                    T('Recupero arcano', 'Una volta al giorno, dopo un riposo breve, recupera slot per un totale di livelli pari alla metà del livello da mago (arrotondata per eccesso, nessuno di 6° o più).')]},
  'Monaco': {'prim': 'Destrezza e Saggezza', 'skN': 2, 'sk': ['acrobazia', 'atletica', 'furtivita', 'intuizione', 'religione', 'storia'], 'armi': 'Armi semplici e armi da guerra con la proprietà leggera', 'arm': '', 'str': 'Uno strumento da artigiano o musicale a scelta',
             'eq': [{'items': [['Lancia', 1], ['Pugnale', 5], ['Strumento da artigiano o musicale (a scelta)', 1], ['Dotazione da esploratore', 1]], 'mo': 11}, {'mo': 50}], 'acMode': 'monk',
             'priv': [T('Arti marziali', 'Senza armatura né scudo: d6 ai colpi senz\'armi e alle armi da monaco, può usare Destrezza, colpo senz\'armi come azione bonus.'),
                      T('Difesa senza armatura', 'Senza armatura né scudo: CA = 10 + mod. Destrezza + mod. Saggezza.')]},
  'Paladino': {'prim': 'Forza e Carisma', 'skN': 2, 'sk': ['atletica', 'intimidire', 'intuizione', 'medicina', 'persuasione', 'religione'], 'armi': 'Armi semplici e da guerra', 'arm': 'Armature leggere, medie e pesanti; scudi', 'str': '',
               'eq': [{'items': [['Cotta di maglia', 1], ['Scudo', 1], ['Spada lunga', 1], ['Giavellotto', 6], ['Amuleto (simbolo sacro)', 1], ['Dotazione da sacerdote', 1]], 'mo': 9}, {'mo': 150}],
               'trucchetti': [0] * 20, 'prep': HALF_PREP, 'lista': 'paladino', 'master': 2,
               'priv': [T('Imposizione delle mani', 'Riserva di PF pari a 5 × livello da paladino; azione bonus per curare o togliere la condizione avvelenato (5 PF).'),
                        T('Incantesimi', 'Mezzo incantatore, caratteristica Carisma.'),
                        T("Padronanza d'armi", 'Usa le proprietà di padronanza di due tipi di armi (cambiabili a ogni riposo lungo).')]},
  'Ranger': {'prim': 'Destrezza e Saggezza', 'skN': 3, 'sk': ['addestrare', 'atletica', 'furtivita', 'indagare', 'intuizione', 'natura', 'percezione', 'sopravvivenza'], 'armi': 'Armi semplici e da guerra', 'arm': 'Armature leggere e medie; scudi', 'str': '',
             'eq': [{'items': [['Armatura di cuoio borchiato', 1], ['Scimitarra', 1], ['Spada corta', 1], ['Arco lungo', 1], ['Frecce (20)', 1], ['Faretra', 1], ['Rametto di vischio (focus druidico)', 1], ['Dotazione da esploratore', 1]], 'mo': 7}, {'mo': 150}],
             'trucchetti': [0] * 20, 'prep': HALF_PREP, 'lista': 'ranger', 'master': 2,
             'priv': [T('Incantesimi', 'Mezzo incantatore, caratteristica Saggezza.'),
                      T('Nemico prescelto', 'Marchio del cacciatore sempre preparato; lo lancia gratis 2 volte per riposo lungo (di più ai livelli alti).'),
                      T("Padronanza d'armi", 'Usa le proprietà di padronanza di due tipi di armi (cambiabili a ogni riposo lungo).')]},
  'Stregone': {'prim': 'Carisma', 'skN': 2, 'sk': ['arcano', 'inganno', 'intimidire', 'intuizione', 'persuasione', 'religione'], 'armi': 'Armi semplici', 'arm': '', 'str': '',
               'eq': [{'items': [['Lancia', 1], ['Pugnale', 2], ['Cristallo (focus arcano)', 1], ['Dotazione da avventuriero', 1]], 'mo': 28}, {'mo': 50}],
               'trucchetti': CL3(4, 5, 6), 'prep': [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22], 'lista': 'stregone',
               'priv': [T('Incantesimi', 'Incantatore completo, caratteristica Carisma.'),
                        T('Stregoneria innata', 'Azione bonus per 1 minuto: +1 alla CD degli incantesimi da stregone e vantaggio ai loro tiri per colpire. 2 usi per riposo lungo.')]},
  'Warlock': {'prim': 'Carisma', 'skN': 2, 'sk': ['arcano', 'indagare', 'inganno', 'intimidire', 'natura', 'religione', 'storia'], 'armi': 'Armi semplici', 'arm': 'Armature leggere', 'str': '',
              'eq': [{'items': [['Armatura di cuoio', 1], ['Falcetto', 1], ['Pugnale', 2], ['Globo (focus arcano)', 1], ['Libro (scienze occulte)', 1], ['Dotazione da studioso', 1]], 'mo': 15}, {'mo': 100}],
              'trucchetti': CL3(2, 3, 4), 'prep': [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15], 'lista': 'warlock',
              'priv': [T('Suppliche occulte', 'Una supplica occulta a scelta (per esempio Patto della lama, del tomo o della catena).'),
                       T('Magia del patto', 'Slot del patto che tornano con il riposo breve, caratteristica Carisma.')]},
}
# consigli per chi inizia (nostri, non dell'SRD): ordine delle caratteristiche, abilità e incantesimi utili
CONS = {
  'Barbaro': (['for', 'cos', 'des', 'sag', 'car', 'int'], ['atletica', 'percezione'], [], []),
  'Bardo': (['car', 'des', 'cos', 'sag', 'int', 'for'], ['persuasione', 'percezione', 'inganno'], ['Beffa crudele', 'Luce'], ['Parola guaritrice', 'Sussurri dissonanti', 'Sonno', 'Charme su persone']),
  'Chierico': (['sag', 'cos', 'for', 'des', 'car', 'int'], ['intuizione', 'medicina'], ['Fiamma sacra', 'Guida', 'Taumaturgia'], ['Cura ferite', 'Parola guaritrice', 'Benedizione', 'Scudo della fede']),
  'Druido': (['sag', 'cos', 'des', 'int', 'car', 'for'], ['percezione', 'natura'], ['Produrre fiamma', 'Guida'], ['Cura ferite', 'Intralciare', 'Parola guaritrice', 'Bacche benefiche']),
  'Guerriero': (['for', 'cos', 'des', 'sag', 'car', 'int'], ['atletica', 'percezione'], [], []),
  'Ladro': (['des', 'cos', 'sag', 'int', 'car', 'for'], ['furtivita', 'percezione', 'acrobazia', 'indagare'], [], []),
  'Mago': (['int', 'cos', 'des', 'sag', 'car', 'for'], ['arcano', 'indagare'], ['Dardo di fuoco', 'Mano magica', 'Luce'], ['Dardo incantato', 'Scudo', 'Armatura magica', 'Sonno']),
  'Monaco': (['des', 'sag', 'cos', 'for', 'int', 'car'], ['acrobazia', 'furtivita'], [], []),
  'Paladino': (['for', 'car', 'cos', 'sag', 'des', 'int'], ['atletica', 'persuasione'], [], ['Benedizione', 'Cura ferite']),
  'Ranger': (['des', 'sag', 'cos', 'for', 'int', 'car'], ['percezione', 'furtivita', 'sopravvivenza'], [], ['Marchio del cacciatore', 'Cura ferite']),
  'Stregone': (['car', 'cos', 'des', 'sag', 'int', 'for'], ['persuasione', 'intuizione'], ['Dardo di fuoco', 'Raggio di gelo', 'Mano magica', 'Luce'], ['Dardo incantato', 'Scudo']),
  'Warlock': (['car', 'cos', 'des', 'sag', 'int', 'for'], ['inganno', 'arcano'], ['Deflagrazione occulta', 'Mano magica'], ['Sortilegio', 'Ritirata rapida']),
}
for n, (o, sk, tr, inc) in CONS.items(): CLASSI[n]['cons'] = {'ord': o, 'sk': sk, 'tr': tr, 'inc': inc}

out = {'fonte': "SRD 5.2.1 (Wizards of the Coast, licenza CC BY 4.0): https://creativecommons.org/licenses/by/4.0/legalcode",
       'specie': SPECIE, 'background': BACKGROUND, 'talenti': TALENTI, 'classi': CLASSI}
json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print('scritto', OUT, os.path.getsize(OUT), 'byte')

# ---------- livelli (public/data/livelli_it.json): privilegi 1-20 e sottoclassi dall'SRD (privilegi.json, generato da
# privilegi.py dal PDF), più quello che serve alla procedura «Sali di livello» ----------
PRIV = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'privilegi.json'), encoding='utf8'))
ASI = {'Guerriero': [4, 6, 8, 12, 14, 16], 'Ladro': [4, 8, 10, 12, 16]}
REQ = {'Barbaro': [['for']], 'Bardo': [['car']], 'Chierico': [['sag']], 'Druido': [['sag']], 'Guerriero': [['for', 'des']], 'Ladro': [['des']],
       'Mago': [['int']], 'Monaco': [['des'], ['sag']], 'Paladino': [['for'], ['car']], 'Ranger': [['des'], ['sag']], 'Stregone': [['car']], 'Warlock': [['car']]}
# multiclasse: cosa si ottiene entrando nella classe dopo il 1° livello (SRD, «Come personaggio multiclasse»)
MC = {'Barbaro': {'armi': 'Armi da guerra', 'arm': 'Scudi'}, 'Bardo': {'arm': 'Armature leggere', 'skN': 1, 'str': 'Uno strumento musicale a scelta'},
      'Chierico': {'arm': 'Armature leggere e medie; scudi'}, 'Druido': {'arm': 'Armature leggere; scudi'},
      'Guerriero': {'armi': 'Armi da guerra', 'arm': 'Armature leggere e medie; scudi'}, 'Ladro': {'arm': 'Armature leggere', 'skN': 1, 'str': 'Arnesi da scasso'},
      'Mago': {}, 'Monaco': {}, 'Paladino': {'armi': 'Armi da guerra', 'arm': 'Armature leggere e medie; scudi'},
      'Ranger': {'armi': 'Armi da guerra', 'arm': 'Armature leggere e medie; scudi', 'skN': 1}, 'Stregone': {}, 'Warlock': {'arm': 'Armature leggere'}}
STILE = {'Guerriero': [1], 'Paladino': [2], 'Ranger': [2]}
MAESTRIA = {'Ladro': {1: 2, 6: 2}, 'Bardo': {2: 2, 9: 2}, 'Ranger': {9: 2}}
PADR = {'Barbaro': {1: 2, 4: 3, 10: 4}, 'Guerriero': {1: 3, 4: 4, 10: 5, 16: 6}, 'Ladro': {1: 2}, 'Paladino': {1: 2}, 'Ranger': {1: 2}}
SUPPLICHE = [1, 3, 3, 3, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10]
# incantesimi sempre preparati delle sottoclassi (tabelle dell'SRD)
SUB_INC = {
  'chierico': {3: ['Aiuto', 'Benedizione', 'Cura ferite', 'Ristorare inferiore'], 5: ['Parola guaritrice di massa', 'Rinascita'], 7: ['Aura di vita', 'Interdizione alla morte'], 9: ['Ristorare superiore', 'Cura ferite di massa']},
  'paladino': {3: ['Protezione dal bene e dal male', 'Scudo della fede'], 5: ['Aiuto', 'Zona di verità'], 9: ['Faro di speranza', 'Dissolvi magie'], 13: ['Libertà di movimento', 'Guardiano della fede'], 17: ['Comunione', 'Colpo infuocato']},
  'stregone': {3: ['Alterare se stesso', 'Globo cromatico', 'Comando', 'Soffio del drago'], 5: ['Paura', 'Volare'], 7: ['Occhio arcano', 'Charme sui mostri'], 9: ['Conoscenza delle leggende', 'Richiama drago']},
  'warlock': {3: ['Comando', 'Mani brucianti', 'Raggio rovente', 'Suggestione'], 5: ['Nube maleodorante', 'Palla di fuoco'], 7: ['Muro di fuoco', 'Scudo di fuoco'], 9: ['Costrizione', 'Piaga degli insetti']},
}
TERRA = {'Terra arida': {3: ['Dardo di fuoco', 'Mani brucianti', 'Sfocatura'], 5: ['Palla di fuoco'], 7: ['Inaridire'], 9: ['Muro di pietra']},
         'Terra polare': {3: ['Blocca persone', 'Nube di nebbia', 'Raggio di gelo'], 5: ['Tempesta di nevischio'], 7: ['Tempesta di ghiaccio'], 9: ['Cono di freddo']},
         'Terra temperata': {3: ['Passo velato', 'Sonno', 'Stretta folgorante'], 5: ['Fulmine'], 7: ['Libertà di movimento'], 9: ['Traslazione arborea']},
         'Terra tropicale': {3: ['Fiotto acido', 'Raggio di infermità', 'Ragnatela'], 5: ['Nube maleodorante'], 7: ['Metamorfosi'], 9: ['Piaga degli insetti']}}
LIV = {'fonte': out['fonte'], 'classi': {}, 'talenti': PRIV['_talenti']}
for n, c in CLASSI.items():
    p = PRIV[n.lower()]
    sub = dict(p['sub']); k = n.lower()
    if k in SUB_INC: sub['inc'] = SUB_INC[k]
    if k == 'druido': sub['terre'] = TERRA
    if k == 'bardo': sub['skN'] = 3                                # Collegio della Sapienza: Competenze bonus
    LIV['classi'][n] = {'priv': p['priv'], 'sub': sub, 'asi': ASI.get(n, [4, 8, 12, 16]), 'req': REQ[n], 'mc': MC[n],
                        'stile': STILE.get(n, []), 'maestria': MAESTRIA.get(n, {}), 'padr': PADR.get(n, {}),
                        'suppliche': SUPPLICHE if n == 'Warlock' else None,
                        'trucchetti': c.get('trucchetti'), 'prep': c.get('prep'), 'lista': c.get('lista'), 'cons': c.get('cons')}
OUT2 = os.path.join(ROOT, 'public', 'data', 'livelli_it.json')
json.dump(LIV, open(OUT2, 'w'), ensure_ascii=False, separators=(',', ':'))
print('scritto', OUT2, os.path.getsize(OUT2), 'byte')
