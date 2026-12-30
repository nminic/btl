import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SYMBOL, type ActionSymbol } from '../app/actionSymbol'
import { sources, WHOLE_PORTAL } from '../test/sources'

/**
 * WHICH BUTTONS CARRY A SYMBOL AND WHICH KEEP THEIR WORD, held over the whole
 * portal (owner, 20.10.2026: „nego da budu simboli nalik krstiću, olovci, dva
 * dokumenta i sl."; the map of symbols and the buttons that keep their word were
 * chosen by the owner the same day from the ones offered to him, PDL „Mapa
 * simbola" and „Obim, redosled i opis").
 *
 * Two questions, both read off the source with the compiler's own parser:
 *
 * 1. **Every `ActionButton` and `ActionLink` carries the symbol its word is owed.**
 *    The word is a key of the dictionary, and `SYMBOL_OF` below says which symbol
 *    that key carries. That table is the only list written by hand here; the same
 *    key therefore carries the same symbol on every screen, and a key nobody has
 *    given a symbol fails until somebody does.
 * 2. **Every bare button whose text is a word of the dictionary keeps its word on
 *    purpose.** Its key is on `STAYS_A_WORD`, with the reason. A key owed a symbol
 *    fails there and names the symbol, and a key on neither list fails until it is
 *    decided about, so a new button is decided about the day it is written and not
 *    found by a review.
 *
 * **`STAYS_A_WORD` is held in both directions.** A key on it that no bare button
 * carries any more fails as well, so it says what the portal draws and nothing it
 * used to.
 *
 * **What it reads, and what it does not.** A bare button is a `<button>`, or a
 * `<Link>` or `<a>` whose `className` names the class `button`, written out or as a
 * choice between written values. A class handed over by a helper is not read: the
 * two links of a visitor in the header (`app/Shell.tsx`, `waitingFor(...)`) are
 * outside this floor, and they are links to other screens and keep their word. Its text
 * is read where it is a call of `t` with a written key, or a choice between two
 * written keys (`t(open ? 'a' : 'b')`, or `open ? t('a') : t('b')`). A text that
 * arrives any other way (a variable, a prop, a word built in a helper) is not read,
 * and such a button is outside this floor: `DeleteSheet` in
 * `pages/admin/DeleteSheet.tsx`, which draws `opener ?? t('admin.form.delete')`, is
 * the one that matters, and it is converted by hand with the shared paths.
 *
 * The component is found through the import and not by its name, so a screen that
 * imports it under another name is read all the same.
 */

const SRC = join(process.cwd(), 'src')

/** A module by its place under `src`, spelt the one way on either platform. */
function named(path: string): string {
  return relative(SRC, path).split(sep).join('/')
}

const AS_THE_BUNDLER_DOES: ts.CompilerOptions = {
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
}

const sr: unknown = JSON.parse(readFileSync(join(SRC, 'i18n/sr.json'), 'utf-8'))

/** The Serbian word under a key of the dictionary, or nothing. */
function wordOf(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (inside, part) =>
        typeof inside === 'object' && inside !== null ? Reflect.get(inside, part) : undefined,
      sr,
    )
}

/**
 * THE KEY OF EVERY WORD THAT IS DRAWN AS A SYMBOL, with the symbol and the word
 * the owner's map names it by (PDL 20.10.2026, „Mapa simbola"). The word is held
 * against the dictionary, so a key written against the wrong word fails here.
 */
const SYMBOL_OF = new Map<string, { symbol: ActionSymbol; word: string }>([
  /* The pencil in the head of the sheet of a competition, which leads to its form in the administration
     (pages/Leagues.tsx, owner 21.11.2026). */
  ['admin.change', { symbol: SYMBOL.pencil, word: 'Izmeni' }],
  ['admin.dropRace', { symbol: SYMBOL.cross, word: 'Izbaci' }],
  /* „Nova trka” in the column Akcije of the screen „Događaji” (the plan of 20.12.2026: „⎘ Kopiraj događaj · ＋ Nova trka
     · × Obriši događaj”), drawn by the screen's own `IconAction` and not by an `ActionButton`. */
  ['eventTable.newRace', { symbol: SYMBOL.plus, word: 'Nova trka' }],
  /* Taking a member out of a team in the administration (PDL P13, 23.11.2026): the same word as taking a race out
     of a league just above, and so the same symbol. Derived from that row, not a new decision. */
  ['admin.teamMemberOut', { symbol: SYMBOL.cross, word: 'Izbaci' }],
  /* The two arrows of the sponsors' manual order (PDL 24.11.2026, „Redosled u traci: glavni sponzor prvi,
     pa ručni redosled koji se podešava u administraciji"): one place up and one down, the two arrows the
     map already draws for a card that opens and folds. MY CHOICE of symbol, not a decision. */
  ['admin.sponsorUp', { symbol: SYMBOL.up, word: 'Pomeri gore' }],
  ['admin.sponsorDown', { symbol: SYMBOL.down, word: 'Pomeri dole' }],
  /* „Pogledaj na naslovnoj” in the column Akcije of the screen „Sponzori” (owner, 21.12.2026, (5), the plan drawing it
     as „◫”): the front page with its strip. */
  ['sponsorTable.frontPage', { symbol: SYMBOL.frontPage, word: 'Pogledaj na naslovnoj' }],
  /* „Verzije” in the column Akcije of the screen „Statične strane” (the plan of 23.12.2026, accepted whole): a clock face, for
     what a text was and what it will be. */
  ['pageTable.versions', { symbol: SYMBOL.versions, word: 'Verzije' }],
  /* „Istorija izmena” in the column Akcije of the screen „Cenovnik” (the plan of 23.12.2026, accepted whole): a clock face, for what the
     price was before. */
  ['priceTable.history', { symbol: SYMBOL.versions, word: 'Istorija izmena' }],
  /* The row of a race in the form of an event (PDL 20.10.2026, derived from the map). */
  ['admin.form.delete', { symbol: SYMBOL.cross, word: 'Obriši' }],
  ['admin.form.open', { symbol: SYMBOL.pencil, word: 'Otvori' }],
  /* „Pošalji…” beside a letter on the page of a competitor (owner, 21.12.2026, N9), on the envelope of the column Akcije; its box says „Pošalji pismo”. */
  ['rosterScreen.page.send', { symbol: SYMBOL.envelope, word: 'Pošalji…' }],
  /* And what the box of the invitation says where it cannot act (owner, 25.10.2026), on the same envelope. */
  ['admin.invitationNotNeeded', { symbol: SYMBOL.envelope, word: 'Član je već postavio lozinku.' }],
  ['admin.invitationNoAccount', { symbol: SYMBOL.envelope, word: 'Član nema nalog na portalu.' }],
  /* The name of a Facebook post on the screen „Posete” (27.12.2026), corrected as any other word of a row is. */
  ['visits.posts.rename', { symbol: SYMBOL.pencil, word: 'Upiši naziv' }],
  ['event.copy', { symbol: SYMBOL.copy, word: 'Kopiranje' }],
  ['event.edit', { symbol: SYMBOL.pencil, word: 'Izmena' }],
  /* The pencil on every result of the event page (PDL P9, 18.10.2026), named by whose run it is. */
  ['leagueResults.edit', { symbol: SYMBOL.pencil, word: 'Izmeni' }],
  /* Taking a row out of the entry of results, as a race is taken out of the form of an event. */
  ['leagueResults.remove', { symbol: SYMBOL.cross, word: 'Ukloni' }],
  /* Beside a member's own rating on the page of its event (owner, 20.10.2026). */
  ['event.editOwnRating', { symbol: SYMBOL.pencil, word: 'Izmeni svoju ocenu' }],
  ['myResults.change', { symbol: SYMBOL.pencil, word: 'Izmeni' }],
  ['myResults.sendAgain', { symbol: SYMBOL.again, word: 'Ispravi i pošalji ponovo' }],
  /* An invitation into a racing pair, as one into a team (PDL 20.10.2026, derived). */
  /* The act of the row that opens the window „Beleške” (27.12.2026, the accepted drawing of the panel), and the two acts on a
     note inside it, derived from the map. */
  ['rosterNotes.action', { symbol: SYMBOL.note, word: 'Beleške' }],
  ['rosterNotes.edit', { symbol: SYMBOL.pencil, word: 'Izmeni' }],
  ['rosterNotes.delete', { symbol: SYMBOL.cross, word: 'Obriši' }],
  ['pair.accept', { symbol: SYMBOL.check, word: 'Prihvati' }],
  /* A line of a bank statement on the row of its payer (owner, 25.10.2026, PDL „Učitavanje izvoda: dva odgovora od
     25.10.2026"): „Nije članarina” closes the line. */
  /* The course of a race, held while something else of it is out: the button `DeleteSheet` opens with (27.12.2026). */
  ['raceCourse.remove', { symbol: SYMBOL.cross, word: 'Obriši stazu' }],
  ['review.statement.setAside', { symbol: SYMBOL.cross, word: 'Nije članarina' }],
  ['pair.refuse', { symbol: SYMBOL.cross, word: 'Odbij' }],
  /* The two invitations at the end of the row of the name on a profile (owner, 22.11.2026, PDL „„Pozovi u trkački
     par” na profilu postaje dugme sa simbolom, kao „Pozovi u tim”): the person with the plus „Pozovi u tim” has
     been drawn as since 21.11.2026, and two people side by side for the pair. */
  ['pair.invite', { symbol: SYMBOL.twoPeople, word: 'Pozovi u trkački par' }],
  /* The envelope on a profile, the way to write to its member (owner, 28.11.2026: „piše se sa profila”). */
  ['profile.write', { symbol: SYMBOL.envelope, word: 'Piši članu' }],
  ['teams.invite', { symbol: SYMBOL.personPlus, word: 'Pozovi u tim' }],
  ['review.amend', { symbol: SYMBOL.pencil, word: 'Ispravi' }],
  ['review.approve', { symbol: SYMBOL.check, word: 'Odobri' }],
  /* In a queue of things to check, it goes back to the member with a reason. */
  ['review.sendBack', { symbol: SYMBOL.back, word: 'Odbij' }],
  ['teams.edit', { symbol: SYMBOL.pencil, word: 'Izmeni' }],
  ['teams.inviteAccept', { symbol: SYMBOL.check, word: 'Prihvati' }],
  ['teams.inviteRefuse', { symbol: SYMBOL.cross, word: 'Odbij' }],
  ['teams.inviteWithdraw', { symbol: SYMBOL.back, word: 'Povuci poziv' }],
  ['teams.joinRefused', { symbol: SYMBOL.cross, word: 'Odbij' }],
  ['teams.joinTaken', { symbol: SYMBOL.check, word: 'Primi u tim' }],
  ['verification.activate', { symbol: SYMBOL.check, word: 'Aktiviraj' }],
  ['verification.delete', { symbol: SYMBOL.cross, word: 'Obriši' }],
  ['verification.openCard', { symbol: SYMBOL.down, word: 'Prikaži' }],
  ['verification.foldCard', { symbol: SYMBOL.up, word: 'Sakrij' }],
])

/* Why a button keeps its word, said once each. */
const LISTED =
  'named among the buttons that keep their word (PDL 20.10.2026, „Mapa simbola")'
const DRAWN_AS_WORDS = 'words in the draft the owner approved (PDL 26.12.2026)'
const FORM =
  'a button of a form or of a box that asks for something, which keeps its word (PDL 20.10.2026, „Obim, redosled i opis")'
const ANSWER = 'an answer to a confirmation, which keeps its word (PDL 20.10.2026, „Obim, redosled i opis")'
const NOT_AN_ACTION =
  'not an action on one thing but a way about the portal: a tab, a pager, a heading that opens a box, a link to another screen. Derived 20.10.2026 from the decision being about actions on one thing (PDL „Obim, redosled i opis")'

/** THE BUTTONS THAT KEEP THEIR WORD, each with its reason. */
const STAYS_A_WORD = new Map([
  ['visits.posts.all', NOT_AN_ACTION],
  ['visits.posts.last', NOT_AN_ACTION],
  ['account.passwordSubmit', FORM],
  /* The two of moving the address one signs in with (25.12.2026): the button of that form, and the one that brings
     the form back once its message has gone. */
  ['account.emailSubmit', FORM],
  ['account.emailAnother', FORM],
  ['confirmNewAddress.submit', FORM],
  /* What a member's profile shows of his birthday (owner, 26.12.2026): the choice holds once this is pressed. */
  ['account.save', FORM],
  ['admin.addRace', FORM],
  /* The kinds of the points of a course (27.12.2026), chosen in a form under the race and sent at once. */
  ['raceCourse.saveKinds', FORM],
  /* „Dodaj člana” under a team in the administration (PDL P13, 23.11.2026): the button of the box that asks for the
     member, the same kind of button as „Dodaj u ligu” just above. Derived from that row, not a new decision. */
  ['admin.teamMemberAdd', FORM],
  ['admin.changeToExemption', LISTED],
  /* The payment over an exemption, in „Sve sezone” beside the change the other way (owner, 22.12.2026). */
  ['admin.recordPayment', LISTED],
  ['admin.form.back', NOT_AN_ACTION],
  ['admin.form.new.races', LISTED],
  ['bio.send', FORM],
  ['calendar.today', NOT_AN_ACTION],
  /* The map of the races as it stands at rest: where the reader looks, and a word in the approved drawing (owner,
     28.12.2026). */
  ['profile.map.back', NOT_AN_ACTION],
  ['data.retry', LISTED],
  /* The one button that opens and shortens a list on the page of an event, a word in the approved draft (owner, 26.12.2026). */
  ['event.after.showAll', DRAWN_AS_WORDS],
  ['event.after.showLess', DRAWN_AS_WORDS],
  ['editor.add', FORM],
  ['editor.cancel', FORM],
  ['editor.removeLink', FORM],
  /* The window of a table of the text (23.12.2026): the three under its fields. A row and a column are deleted by a cross. */
  ['editor.addRow', FORM],
  ['editor.addColumn', FORM],
  ['editor.deleteTable', FORM],
  /* The owner's answer of 20.10.2026, on being asked: it stays a word. */
  ['event.addComment', 'the link to the rating of an event keeps its word (owner, 20.10.2026, on being asked)'],
  ['event.commentCancel', FORM],
  ['event.commentSend', FORM],
  ['event.enterResult', LISTED],
  ['event.goingOn', LISTED],
  ['event.writeSend', FORM],
  ['forgottenPassword.sending', FORM],
  ['forgottenPassword.submit', FORM],
  ['form.close', FORM],
  ['home.calcReset', LISTED],
  ['leagueResults.addRow', LISTED],
  ['leagueResults.save', FORM],
  /* The owner named the button in as many words, „Obriši nalog" (20.11.2026, „Moze li na kraju strane Moja Članarina da
     bude Obriši nalog"), as he named „Aktiviraj članstvo" below: derived from that, a word and not a symbol. */
  [
    'membership.deleteAccount',
    'the button at the end of „Moja članarina" that the owner named „Obriši nalog" (20.11.2026): a word and not a symbol',
  ],
  ['membership.leaveTeam', LISTED],
  ['membership.leaveTeamKeep', ANSWER],
  ['membership.leaveTeamSure', ANSWER],
  /* The one click that lets a member in on his balance, and the button is NAMED in the decision, so the word is the owner's. */
  /* The race chosen for a result is let go of, and what was just sent is opened again (owner, 30.12.2026: „dugme Promeni" is
     named in the decision, and the draft he approved draws both as words). */
  ['newResult.changeTheRace', 'the button the owner’s decision names „Promeni” (PDL 30.12.2026)'],
  ['newResult.changeTheSent', 'a way to the form of what was sent, a word in the draft the owner approved (PDL 30.12.2026)'],
  [
    'membership.letMeIn',
    'the button of a member whose balance covers the fee, which the owner named „Aktiviraj članstvo" (PDL 25.10.2026, the same word as in message G): a word and not a symbol',
  ],
  /* THE ACTIONS OF THE SCREEN „TAKMIČARI” ARE WORDS IN A LINE OF THE TABLE AND NEVER SYMBOLS (owner, 19.12.2026, PDL
     „Ekran „Takmičari” u administraciji”: „Akcioni linkovi se nikad ne skraćuju trima tačkama; nazivi akcija su kratki na
     svim jezicima portala”, and the draft he approved draws every one of them as a word). Derived from that decision. */
  /* THE SCREEN „DOGAĐAJI”, PHASE 1 (20.12.2026): the actions of a row of the table are symbols already (`IconAction`,
     owner 20.12.2026: „Na računaru je akcija samo ikonica”); these are the words of the bar, of a window and of a line. */
  ['eventTable.again', 'the button under a read that failed (the plan: „Rečenica šta nije uspelo i dugme „Ponovi””), as `data.retry`'],
  ['eventTable.newEvent', 'the button at the end of the row of the search (owner, PDL P28a, 30.07.2026, „Dugme „Nov [entitet]” stoji na kraju reda u kom je pretraga”), as „Novi događaj” of the old screen'],
  ['eventTable.addResult', 'a word in the column Rezultati of a race (the plan of 20.12.2026: „„+ Rezultat” stoji na svakom redu trke”)'],
  ['eventTable.cancel', 'the button of the row that enters a result on a telephone (the plan: „„+ Rezultat” otvara unos sa … vidljivim „Sačuvaj” i „Odustani”, jer telefon nema Enter i Esc”)'],
  ['eventTable.save', 'the same, „Sačuvaj”'],
  ['eventTable.copy', 'a button of the window „Podaci događaja” (the plan: „Obriši događaj Kopiraj Odustani Sačuvaj”); in the column Akcije it is a symbol already'],
  ['eventTable.deleteEvent', 'the red button of the window „Podaci događaja” (the plan, the same row); in the column Akcije it is a symbol already'],
  /* THE GROUP REVIEW OF „DOGAĐAJI” (22.12.2026): the words of the approved plan `grupni-pregled-plan-v1.html`, each a
     button of the bar or of the window that names what it does. */
  ['groupReview.open', 'the button of the bar of „Zahteva akciju” that opens the group review (the plan: „Odobri sve”)'],
  ['groupReview.skip', 'the button of an item of a group (the plan: „Preskoči”)'],
  ['groupReview.unskip', 'the same, on an item skipped (the plan: „Vrati”)'],
  ['groupReview.next', 'the step to the next group (the plan: „Pregledane (N), dalje”)'],
  ['groupReview.onward', 'the same step over a group whose every item is skipped (the plan: „Dalje”)'],
  ['groupReview.back', 'a step back inside the window (owner, 22.12.2026, (c): „Dugme „Nazad” unutar prozora grupnog pregleda je dozvoljeno”)'],
  ['groupReview.approveAll', 'the one button that publishes (the plan: „Odobri sve pregledane (N)”)'],
  ['groupReview.retry', 'the button under an outcome with items not sent (the plan: „Pokušaj ponovo”)'],
  /* THE SCREEN „SPONZORI” (21.12.2026): the actions of the column Akcije are symbols already; these are the words of
     the bar and of the lines of a row, as the plan draws them. */
  ['sponsorTable.newSponsor', 'the button at the end of the row of the sentence over the table (the plan of 21.12.2026, „Novi sponzor”), as „Novi sponzor” of the old screen'],
  ['sponsorTable.logo', 'a word in the first line of the column Logo that opens „Logo sponzora” (the plan of 21.12.2026, „Sličica loga … i veza „Logo””)'],
  ['sponsorTable.addLogo', 'a word in the second line of the column Logo (the plan of 21.12.2026, „Dodaj logo”, orange where the sponsor is switched on, grey where not)'],
  ['sponsorTable.serbian', 'a word in the first line of the column Opis that opens „Podaci sponzora” (the plan of 21.12.2026, „Srpski · 143/200”)'],
  ['sponsorTable.english', 'a word in the second line of the column Opis (the plan of 21.12.2026, „Engleski · 165/200”)'],
  ['sponsorTable.addEnglish', 'a word in the second line of the column Opis (the plan of 21.12.2026, „Dodaj engleski”, prigušeno)'],
  /* THE SCREEN „LIGE” (the plan of 21.12.2026 accepted whole, owner 21.12.2026). On a telephone the filters stand
     behind a button that names how many are chosen (owner, 18.12.2026: „Filteri (N)”). */
  ['leagueTable.filters', NOT_AN_ACTION],
  /* THE SCREEN „STATIČNE STRANE” (the plan of 23.12.2026, accepted whole): words in the lines of its table and in its windows,
     each named in the plan or by the step it takes there. */
  ['pageText.version', 'the version in force in the column Važeći tekst, which opens „Verzije” (the plan of 23.12.2026)'],
  ['pageTable.start', 'a word in the column Nacrt that begins a draft (the plan of 23.12.2026, „Napravi izmenu”)'],
  ['pageTable.goOn', 'the same where there is one (the plan of 23.12.2026, „Nastavi nacrt”)'],
  ['pageTable.toReview', 'a word in the column Engleski, orange, that opens the writing at the English (the plan of 23.12.2026, „za pregled”)'],
  ['pageEditor.add', 'the button under the list of the sections (the plan of 23.12.2026, „Dodaj sekciju”)'],
  ['pageEditor.delete', 'the red word under the open section (the plan of 23.12.2026, „Obriši sekciju”)'],
  ['pageEditor.discard', 'the red word at the end of the window (the plan of 23.12.2026, „Odbaci nacrt”)'],
  ['pageEditor.overwrite', 'an answer to a draft saved from elsewhere: his words stay'],
  ['pageEditor.load', 'the other answer: the saved ones do'],
  ['pageEditor.propose', 'the button over the English of a section (the plan of 23.12.2026, „Predloži prevod”)'],
  ['pageEditor.keepOld', 'the other answer to a proposal'],
  ['pageEditor.reviewed', 'the word of the writer that he read the English (the plan of 23.12.2026, „Pregledano”)'],
  /* „Sledeća za pregled (N)” above the text and the one named under the English: both lead to the next section that waits
     to be read and do nothing to it, as the two of the pager. */
  ['pageEditor.nextToReview', NOT_AN_ACTION],
  ['pageEditor.nextNamed', NOT_AN_ACTION],
  ['pageReview.compare', 'the button that measures the draft against the latest version'],
  /* What did not change in a section, shown whole or folded again: the reader's own view, as the text of a verification. */
  ['pageReview.whole', NOT_AN_ACTION],
  ['pageReview.onlyChanged', NOT_AN_ACTION],
  ['pageReview.openSection', 'the button of a finding that opens the section it is about'],
  /* THE BOXES OF A PAGE (the plan of 25.12.2026, accepted by the owner with „Kreni”): each of these stands as a word in the
     drawing of the plan, beside the heading of its box or in the sentence it answers. */
  ['pageReview.openArticle', 'the same button where the finding is about an article (the plan of 25.12.2026, „Otvori član”)'],
  ['pageEditor.edit', 'the word beside the heading of a box that is only read (the plan of 25.12.2026, „Izmeni”)'],
  ['pageEditor.addIntro', 'a word under the heading of a section without one (the plan of 25.12.2026, „Dodaj uvodni tekst sekcije”)'],
  ['pageEditor.moveElsewhere', 'a word under the open article, beside its two arrows (the plan of 25.12.2026, „Premesti u drugu sekciju”)'],
  ['pageEditor.deleteArticle', 'the red word beside it (the plan of 25.12.2026, „Obriši član”)'],
  ['pageEditor.tie', 'an answer in the sentence about a number typed by hand (the plan of 25.12.2026, „Veži za Član 14.”)'],
  ['pageEditor.leaveAsText', 'the other answer (the plan of 25.12.2026, „Ostavi kao tekst”)'],
  ['pageNumbers.takeBack', 'the word that ends the sentence about what was just added, moved or deleted (the plan of 25.12.2026, „Poništi”)'],
  /* Which references say another number, unfolded and folded again: the reader's own view. */
  ['pageNumbers.show', NOT_AN_ACTION],
  ['pageNumbers.hide', NOT_AN_ACTION],
  /* A reference to a box that is gone, standing in the text in the place of its number: it opens the text it stands in. */
  ['editor.goneArticle', NOT_AN_ACTION],
  ['editor.goneSection', NOT_AN_ACTION],
  /* The other list to choose a reference from: nothing is done to the text by it. */
  ['editor.referSectionInstead', NOT_AN_ACTION],
  ['editor.referArticleInstead', NOT_AN_ACTION],
  ['leagueTable.newLeague', 'the button at the end of the row of the search (owner, PDL P28a, 30.07.2026, „Dugme „Nov [entitet]” stoji na kraju reda u kom je pretraga”), as „Nova liga” of the old screen'],
  ['leagueTable.allYears', 'a word under an empty year that chooses every year again (the plan of 21.12.2026, „Prazno za izabranu godinu”, uz vezu „Sve godine”)'],
  ['leagueTable.hitsElsewhere', 'a word under a search that found nothing in the year chosen, which says where it finds something (the plan of 21.12.2026, „istim obrascem kao ekran Događaji”)'],
  ['leagueTable.clearSearch', 'a word under an empty result of the search, as on the screen „Timovi”'],
  ['leagueTable.addRules', 'a word in the column Tekst (the plan of 21.12.2026, sivo „Dodaj propozicije”)'],
  ['leagueTable.addPrizes', 'a word in the column Tekst (the plan of 21.12.2026, sivo „Dodaj nagrade”)'],
  ['leagueTable.mark', 'a word in the column Prikaz that opens the window at „Znak lige” (the plan of 21.12.2026)'],
  ['leagueTable.addMark', 'a word in the column Prikaz (the plan of 21.12.2026, sivo „Dodaj znak”)'],
  ['leagueTable.addRace', 'a word in the second line of the column Događaja that opens the window at „Trke u ligi” (the plan of 21.12.2026, „Dodaj trku”)'],
  /* PHASE 2 (21.12.2026): the three decisions of a window of the work list, drawn as words in the window (the plan,
     „Prozori”: „Odbij, uz razlog (V) Ispravi (I) Odobri (O)”), with the letter that presses each. */
  ['review.keyed', 'the buttons of a window of the work list of „Događaji”, drawn as words with their letter (the plan of 20.12.2026, „Odbij, uz razlog (V) Ispravi (I) Odobri (O)”)'],
  ['teamTable.newTeam', 'the button at the end of the row of the search (owner, PDL P28a, 30.07.2026, „Dugme „Nov [entitet]” stoji na kraju reda u kom je pretraga”), as „Novi tim” of the old screen'],
  ['teamTable.clearSearch', 'a word under an empty result of the search (the plan of 20.12.2026, „Pretraga bez pogotka: … uz poništavanje pretrage”)'],
  ['teamTable.members', 'a word in the first line of the column Članovi that opens „Članovi tima” (the plan of 20.12.2026, „12 članova”, link)'],
  ['teamTable.addMember', 'a word in the second line of the column Članovi (the plan of 20.12.2026, „Dodaj člana”, prigušeno)'],
  ['teamTable.bio', 'a word in the column Profil that opens „Podaci tima” or the window of a proposal (the plan of 20.12.2026, „Opis”)'],
  ['teamTable.addBio', 'a word in the column Profil (the plan of 20.12.2026, „Dodaj opis”, prigušeno)'],
  ['teamTable.approveLogo', 'a word in the column Profil that opens the window of moderation (the plan of 20.12.2026, „Odobri logo”)'],
  ['teamTable.addLogo', 'a word in the column Profil (the plan of 20.12.2026, „Dodaj logo”, prigušeno)'],
  ['teamTable.logo', 'a word in the column Profil that opens „Logo tima” (the plan of 20.12.2026, „Logo”)'],
  ['teamTable.delete', 'the red button of „Podaci tima” (owner, 19.12.2026, „„Obriši tim” je crveno dugme u prozoru „Podaci tima””); in the column Akcije it is a symbol already (`IconAction`), with these words in its box'],
  ['rosterScreen.allSeasons', 'a word in the second line of the column Članstvo (owner, 19.12.2026, „Sve sezone”)'],
  ['rosterScreen.approveBio', 'a word in the column Profil that opens the window of moderation (owner, 19.12.2026, „Odobri biografiju”)'],
  ['rosterScreen.approvePhoto', 'a word in the column Profil that opens the window of moderation (owner, 19.12.2026, „Odobri fotografiju”)'],
  ['rosterScreen.correctPick', 'a man named in the window of a statement, chosen for a line by „Ispravi” (owner, 19.12.2026)'],
  ['rosterScreen.lineConfirm', 'one of the three words of each line in the window of a statement (owner, 19.12.2026: „svaka stavka ima svoje „Potvrdi”, „Ispravi” i „Nije članarina””)'],
  ['rosterScreen.lineCorrect', 'one of the three words of each line in the window of a statement (owner, 19.12.2026)'],
  ['rosterScreen.lineNotAFee', 'one of the three words of each line in the window of a statement (owner, 19.12.2026)'],
  ['rosterScreen.paymentOf', 'a payment of another season in the second line of the column Članstvo, with its year (owner, 20.12.2026, „Uplata 2028”)'],
  ['rosterScreen.paymentsOf', 'several payments of other seasons in the second line of the column Članstvo (owner, 20.12.2026, „Uplate (N)”)'],
  ['rosterScreen.confirmPayment', 'a word in the line of the column Članstvo (owner, 19.12.2026: „„2027 · Potvrdi uplatu” umesto „2027 · čeka potvrdu””)'],
  ['rosterScreen.importStatement', 'the button over the table the specification names „Import izvoda”, accepted by the owner (19.12.2026)'],
  ['rosterScreen.shirt.button', 'the button over the table that opens the count of the shirts by size, beside „Import izvoda”, not an action on one thing (27.12.2026)'],
  ['rosterScreen.shirt.undo', 'takes back the whole order of shirts just written down, in the window of the count (28.12.2026), the same word and the same reason as `pageNumbers.takeBack`'],
  /* Phase 5a (owner, 21.12.2026, N1; the draft `finalno/takmicari-faza5-nacrt-v1.html`, „Filteri · Filteri (2)”). */
  ['rosterScreen.panel.button', 'the button over the table that opens the panel „Filteri”, not an action on one thing (owner, 21.12.2026, N1)'],
  ['rosterScreen.panel.buttonWith', 'the same button with how many filters are chosen (the draft: „Filteri (2)”)'],
  ['rosterScreen.close', 'the word that shuts the panel „Filteri”, as it shuts every window of the screen (the draft: „Zatvori”)'],
  ['rosterScreen.panel.clear', 'clears every filter of the panel at once, in the panel, in the row of the choice and under an empty list (the draft: „Poništi filtere”)'],
  ['rosterScreen.panel.show', 'the button at the foot of the panel on a telephone, which only shuts it (the draft: „Prikaži 6 takmičara”)'],
  ['rosterScreen.balanceHistory', 'a link in the window „Preporuke” that goes to another window, not an action on one thing: „„Istorija balansa” u prozoru Preporuke ostaje reč, kao veza: to je prelaz na drugi prozor, ne radnja nad stavkom” (owner, 21.12.2026, N10)'],
  /* The box „Google kalendar” of the settings (26.12.2026): the owner named the first by its words („Dodaj u Google kalendar”), and each stands
     alone under what it answers. Derived from the reason of a form, not a new decision. */
  ['googleCalendar.add', FORM],
  ['googleCalendar.reconnect', FORM],
  ['googleCalendar.remove', FORM],
  ['myProfile.signOut', LISTED],
  ['myResults.add', LISTED],
  ['nav.login', NOT_AN_ACTION],
  /* „Kalendar u telefonu” (26.12.2026). The way to the page he renews on is a link to another screen, like `nav.login`; the
     other three are drawn with their words in the drawing the owner approved (25.12.2026, `kalendar-telefon-v1.html`), under
     a choice or a paragraph that asks for them. Derived from the reason of a form, not a new decision. */
  ['nav.membership', NOT_AN_ACTION],
  ['phoneCalendar.make', FORM],
  ['phoneCalendar.newAddress', FORM],
  ['phoneCalendar.iphone.add', FORM],
  /* The running passport: words in the draft of the button and of its window (26.12.2026). */
  ['form.time.done', 'a word in the draft of the choice of a time the owner accepted (27.12.2026)'],
  ['passport.open', DRAWN_AS_WORDS],
  ['passport.share', DRAWN_AS_WORDS],
  ['passport.save', DRAWN_AS_WORDS],
  ['pageOutcome.check', FORM],
  ['newPassword.sending', FORM],
  ['newPassword.submit', FORM],
  ['newResult.another', NOT_AN_ACTION],
  ['newResult.toMine', NOT_AN_ACTION],
  ['pager.next', NOT_AN_ACTION],
  ['pager.previous', NOT_AN_ACTION],
  ['pair.breakUp', LISTED],
  ['picture.send', FORM],
  ['profile.clearFilters', LISTED],
  /* `profile.plannedHeading` stood here as NOT_AN_ACTION from 30.11.2026, the heading of the planned races that is
     the button opening the folded block. It left on the same day the number came to stand beside it (owner, PDL „Uz
     naslov „Planirane trke” stoji broj"): the words are then one span with the number in it, `{t(...)} <span>{n}</span>`,
     and a text that is not a direct child of the button is outside this floor (see the note at the top of the file).
     Held both ways, so an entry the floor cannot read any more goes with it; the button is still a heading that
     opens a box and is no action. */
  ['rankings.men', NOT_AN_ACTION],
  ['rankings.women', NOT_AN_ACTION],
  ['registration.resend', FORM],
  ['review.amendCancel', FORM],
  ['review.amendSave', FORM],
  ['review.cancel', FORM],
  ['review.confirmSendBack', FORM],
  /* „? sve prečice" under the queue of results (O11, 28.11.2026): it opens the box that lists the keys, and acts on
     no run. */
  ['review.keys.lineAll', NOT_AN_ACTION],
  ['review.placeSave', FORM],
  ['rulebook.openSections', NOT_AN_ACTION],
  /* The way out of a locked site: a link to the front page in a new tab, and the button is NAMED in the
     decision, so the word is the owner's and not a candidate for a symbol. */
  [
    'server.lockedOpen',
    'a link to the front page in a new tab, whose button the owner named „Otvori u novoj kartici" (ADL 22.10.2026, „portal to kaže i nudi novu karticu"): a way about the portal and not an action on one thing',
  ],
  /* The way to the sign-in page, in a new tab, under the sentence that says the session ended (PDL 06.12.2026,
     „Kad sesija istekne usred upisa"): a link to another screen, which keeps its word like `nav.login`. */
  ['server.signedOutOpen', NOT_AN_ACTION],
  ['shell.home', NOT_AN_ACTION],
  ['signIn.sending', FORM],
  ['signIn.submit', FORM],
  ['teams.join', LISTED],
  ['teams.joinWithdraw', LISTED],
  /* „Prijavi tim" since 17.11.2026 (owner: „treba da se zove dugme zapravo Prijavi tim"), the same way into
     the form „Predlog tima" that `teams.propose` was; that key still names the address of the form. */
  ['teams.registerTeam', NOT_AN_ACTION],
  /* The administration's button under the mark of a league in its moderation (PDL 23.11.2026, „Pravi logo
     lige”): it saves the box it stands under, the same kind of button as `theirBoxes.pictureSave`. */
  ['leagueMark.save', FORM],
  /* „Sačuvaj logo", the button of the box that sends a sponsor's logo (24.11.2026), the twin of the one above. */
  ['sponsorLogo.save', FORM],
  /* The two buttons of the boxes of a team's logo (PDL 25.11.2026, „Urednik tima postavlja znak tima slikom”): the
     editor's sends the box it stands under for approval, as `picture.send` does, and the administration's saves the
     box it stands under, as `leagueMark.save` does. */
  ['teamLogo.send', FORM],
  ['teamLogo.save', FORM],
  /* The administration's buttons under the picture and the words of a member (PDL 06.11.2026): each saves
     the box it stands under, the same kind of button as `picture.send` and `bio.send` on his own card. */
  ['theirBoxes.pictureSave', FORM],
  ['theirBoxes.wordsSave', FORM],
  /* „Prikaži ceo tekst" under the first four lines of a text on a card of verification (owner, 28.11.2026, O4, and the
     approved draft 07, which draws it as words): it opens the rest of the same text, a box and not a decision. */
  ['verification.foldText', NOT_AN_ACTION],
  ['verification.wholeText', NOT_AN_ACTION],
])

/**
 * THE THREE COMPONENTS WHOSE WORD IS HANDED DOWN TO THEM, with the one symbol each draws.
 *
 * Their word is a prop and not a key, so it cannot be read here; what can be held is
 * that the symbol is the one the owner's map gives the thing they do, and that nothing
 * else on the portal draws a symbol over a word this floor cannot read.
 *
 * - `DeleteSheet` (pages/admin/DeleteSheet.tsx), the first button of every deletion:
 *   „Obriši", or the words a screen hands over („Obriši svoju ocenu").
 * - `CopyField` (components/CopyField.tsx): the name of the value it copies.
 * - `Prompt` (components/Prompt.tsx, `inTheCorner`): the way out of a window that asks nothing, the cross in its corner in the
 *   approved draft of the running passport (26.12.2026).
 */
const HANDED_DOWN = new Map([
  ['pages/admin/DeleteSheet.tsx', SYMBOL.cross],
  ['components/CopyField.tsx', SYMBOL.copy],
  ['components/Prompt.tsx', SYMBOL.cross],
  /* The cross that closes one kind of proof and empties it, named by which of the three it is (`form.proof.drop…`, the draft
     of 30.12.2026). The one beside a picture was „Obriši” from 23.08.2026 (owner: „dugme Obriši na kraju reda”). */
  ['forms/ProofFields.tsx', SYMBOL.cross],
])

/** Where something was found, as a person reading the failure would look for it. */
type Place = { path: string; line: number }

/** A bare button, the keys its text can be, and any character it draws as a symbol. */
export type BareButton = Place & { keys: string[]; glyphs: string[] }

/**
 * An `ActionButton` or `ActionLink`, and what it carries: one pair per branch of a
 * choice, and `unread` where the word or the symbol arrives in a way this does not
 * read.
 */
export type Action = Place & {
  pairs: { key: string; symbol: string }[]
  unread: boolean
  /** The symbols drawn, read on their own, so a word handed down can still be held to one. */
  symbols: string[] | undefined
  /** The classes it is dressed in, where they are written out. */
  look: string[] | undefined
}

/** The shape of a choice between written values, and the values in its order. */
type Leaves = { shape: string; values: string[] } | undefined

/** The keys a call of `t` asks for, in the order of the choice it makes. */
function keysOf(node: ts.Expression, source: ts.SourceFile): Leaves {
  if (ts.isParenthesizedExpression(node)) {
    return keysOf(node.expression, source)
  }

  if (ts.isConditionalExpression(node)) {
    return choice(node, source, keysOf)
  }

  if (ts.isCallExpression(node) && node.expression.getText(source) === 't') {
    const asked = node.arguments[0]

    return asked === undefined ? undefined : written(asked, source)
  }

  return undefined
}

/** A written key, or a choice between written keys. */
function written(node: ts.Expression, source: ts.SourceFile): Leaves {
  if (ts.isParenthesizedExpression(node)) {
    return written(node.expression, source)
  }

  if (ts.isConditionalExpression(node)) {
    return choice(node, source, written)
  }

  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
    ? { shape: '·', values: [node.text] }
    : undefined
}

/** Both branches of a choice, read the same way, and the condition they hang on. */
function choice(
  node: ts.ConditionalExpression,
  source: ts.SourceFile,
  read: (branch: ts.Expression, source: ts.SourceFile) => Leaves,
): Leaves {
  const yes = read(node.whenTrue, source)
  const no = read(node.whenFalse, source)

  return yes === undefined || no === undefined
    ? undefined
    : {
        shape: `(${node.condition.getText(source)} ? ${yes.shape} : ${no.shape})`,
        values: [...yes.values, ...no.values],
      }
}

/** The symbols a `symbol` attribute names through the imported `SYMBOL`. */
function symbolsOf(node: ts.Expression, source: ts.SourceFile, names: Set<string>): Leaves {
  if (ts.isParenthesizedExpression(node)) {
    return symbolsOf(node.expression, source, names)
  }

  if (ts.isConditionalExpression(node)) {
    return choice(node, source, (branch, from) => symbolsOf(branch, from, names))
  }

  return ts.isPropertyAccessExpression(node) && names.has(node.expression.getText(source))
    ? { shape: '·', values: [node.name.text] }
    : undefined
}

/** The local names a file gives to what it imports from one module. */
function importedFrom(path: string, source: ts.SourceFile, wanted: string, exported: string[]): Set<string> {
  const local = new Set<string>()

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue
    }

    const { resolvedModule } = ts.resolveModuleName(
      statement.moduleSpecifier.text,
      path,
      AS_THE_BUNDLER_DOES,
      ts.sys,
    )
    const bindings = statement.importClause?.namedBindings

    if (
      resolvedModule === undefined ||
      named(resolvedModule.resolvedFileName) !== wanted ||
      bindings === undefined ||
      !ts.isNamedImports(bindings)
    ) {
      continue
    }

    for (const one of bindings.elements) {
      if (exported.includes((one.propertyName ?? one.name).text)) {
        local.add(one.name.text)
      }
    }
  }

  return local
}

/** The expression an attribute is given, where it is given one. */
function valueOf(attributes: ts.JsxAttributes, name: string): ts.Expression | undefined {
  for (const one of attributes.properties) {
    if (ts.isJsxAttribute(one) && one.name.getText() === name && one.initializer !== undefined) {
      return ts.isJsxExpression(one.initializer) ? one.initializer.expression : one.initializer
    }
  }

  return undefined
}

/** Every bare button and every action of one file. */
export function buttonsIn(path: string, code: string): { bare: BareButton[]; actions: Action[] } {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const components = importedFrom(path, source, 'components/ActionButton.tsx', ['ActionButton', 'ActionLink'])
  const symbols = importedFrom(path, source, 'app/actionSymbol.ts', ['SYMBOL'])
  const bare: BareButton[] = []
  const actions: Action[] = []
  const placeOf = (node: ts.Node): Place => ({
    path,
    line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
  })

  const walk = (node: ts.Node): void => {
    const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : undefined

    if (opening !== undefined && components.has(opening.tagName.getText(source))) {
      const word = valueOf(opening.attributes, 'word')
      const symbol = valueOf(opening.attributes, 'symbol')
      const keys = word === undefined ? undefined : keysOf(word, source)
      const drawn = symbol === undefined ? undefined : symbolsOf(symbol, source, symbols)
      const read = keys !== undefined && drawn !== undefined && keys.shape === drawn.shape

      actions.push({
        ...placeOf(node),
        unread: !read,
        symbols: drawn?.values,
        look: (() => {
          const dressed = valueOf(opening.attributes, 'className')

          return dressed === undefined ? undefined : written(dressed, source)?.values
        })(),
        pairs: read ? keys.values.map((key, at) => ({ key, symbol: drawn.values[at] ?? '' })) : [],
      })
    }

    if (ts.isJsxElement(node)) {
      const tag = node.openingElement.tagName.getText(source)
      const look = valueOf(node.openingElement.attributes, 'className')
      const classes = look === undefined ? undefined : written(look, source)
      const styled =
        classes !== undefined && classes.values.some((one) => one.split(/\s+/).includes('button'))

      if (tag === 'button' || ((tag === 'Link' || tag === 'a') && styled)) {
        /* A text with no letter and no digit in it is a symbol drawn as a character: „✎" and „×"
           stood on the result row of the event page until 20.10.2026. Only where the character is the
           whole of the text: „+ Dodaj člana" is a word with a sign in front of it and keeps it. */
        const glyphs = node.children.every((child) => ts.isJsxText(child))
          ? node.children
              .map((child) => child.getText(source).trim())
              .filter((text) => text !== '' && !/[\p{L}\p{N}]/u.test(text))
          : []

        if (glyphs.length > 0) {
          bare.push({ ...placeOf(node), keys: [], glyphs })
        }

        for (const child of node.children) {
          const keys =
            ts.isJsxExpression(child) && child.expression !== undefined
              ? keysOf(child.expression, source)
              : undefined

          if (keys !== undefined) {
            bare.push({ ...placeOf(node), keys: keys.values, glyphs: [] })
          }
        }
      }
    }

    ts.forEachChild(node, walk)
  }

  walk(source)

  return { bare, actions }
}

const where = (one: Place) => `${named(one.path)}:${String(one.line)}`

describe('the buttons that act on one thing', () => {
  const portal = sources().filter((one) => one.path.endsWith('.tsx'))
  const found = portal.map((one) => buttonsIn(one.path, one.code))
  const bare = found.flatMap((one) => one.bare)
  const actions = found.flatMap((one) => one.actions)

  it('are looked for over the whole portal, and found', () => {
    /* A sweep that read nothing passes every question below. */
    expect(portal.length).toBeGreaterThan(WHOLE_PORTAL)
    expect(bare.length, 'the bare buttons that carry a word of the dictionary').toBeGreaterThan(60)
    expect(actions.length, 'the buttons drawn as a symbol').toBeGreaterThan(30)
  })

  it('name each word by the word the owner’s map gives it', () => {
    const wrong = [...SYMBOL_OF].filter(([key, { word }]) => wordOf(key) !== word).map(([key]) => key)

    expect(wrong).toEqual([])
  })

  it('give every symbol of the set at least one word', () => {
    const given = new Set([...SYMBOL_OF.values()].map((one) => one.symbol))

    expect([...given].sort()).toEqual(Object.values(SYMBOL).sort())
  })

  it('carry the symbol their word is owed, the same one on every screen', () => {
    const astray = actions.flatMap((one) =>
      one.unread
        ? HANDED_DOWN.get(named(one.path)) === (one.symbols ?? []).join(' ')
          ? []
          : [`${where(one)}: the word or the symbol is not read`]
        : one.pairs
            .filter(({ key, symbol }) => SYMBOL_OF.get(key)?.symbol !== symbol)
            .map(({ key, symbol }) => `${where(one)}: ${key} drawn as ${symbol}, owed ${String(SYMBOL_OF.get(key)?.symbol)}`),
    )

    expect(astray).toEqual([])
  })

  it('keep „Odobri" in the filled look it had', () => {
    /* PDL 20.10.2026 (derived, and the owner's answer the same day): „Odobri" in a queue
       keeps today's filled look, so the one action a row leads with still stands out. */
    const approving = actions.filter((one) => one.pairs.some(({ key }) => key === 'review.approve'))

    expect(approving.length, 'the queues no longer draw „Odobri"').toBeGreaterThan(0)
    expect(
      approving.filter((one) => !(one.look ?? []).some((classes) => classes.split(/\s+/).includes('button--primary'))).map(where),
    ).toEqual([])
  })

  it('take a word handed down only where it is named, and every one named is there', () => {
    const handing = new Map(
      actions.filter((one) => one.unread).map((one) => [named(one.path), (one.symbols ?? []).join(' ')]),
    )

    expect(handing).toEqual(HANDED_DOWN)
  })

  it('leave no word drawn as a word that has not been decided about', () => {
    const undecided = bare.flatMap((one) =>
      one.keys
        .filter((key) => !STAYS_A_WORD.has(key))
        .map((key) =>
          SYMBOL_OF.has(key)
            ? `${where(one)}: ${key} is owed ${String(SYMBOL_OF.get(key)?.symbol)}, draw it with ActionButton`
            : `${where(one)}: ${key} is neither in SYMBOL_OF nor in STAYS_A_WORD`,
        ),
    )

    expect(undecided).toEqual([])
  })

  it('draw no symbol as a character of text', () => {
    /* A character is not a drawn symbol: it carries no box with its word, and a screen reader
       may read it out by its own name, „multiplication sign". The symbols are drawn
       (`app/icons.tsx`). */
    expect(bare.filter((one) => one.glyphs.length > 0).map((one) => `${where(one)}: ${one.glyphs.join(' ')}`)).toEqual([])
  })

  it('keep the words that stay to what the portal draws today', () => {
    const drawn = new Set(bare.flatMap((one) => one.keys))

    expect([...STAYS_A_WORD.keys()].filter((key) => !drawn.has(key)), 'no bare button carries it').toEqual([])
    /* And a key is on one side only. */
    expect([...STAYS_A_WORD.keys()].filter((key) => SYMBOL_OF.has(key))).toEqual([])
  })
})

describe('reading a button out of the source', () => {
  const screenAt = join(SRC, 'pages', 'Example.tsx')

  it('finds the component under whatever name it is imported, and the symbol through SYMBOL', () => {
    const { actions } = buttonsIn(
      screenAt,
      [
        "import { ActionButton as Act, ActionLink } from '../components/ActionButton'",
        "import { SYMBOL as S } from '../app/actionSymbol.ts'",
        'export const a = <Act symbol={S.pencil} word={t("teams.edit")} />',
        'export const b = <ActionLink symbol={S.check} word={t(`review.approve`)} to="/" />',
      ].join('\n'),
    )

    expect(actions.map((one) => ({ line: one.line, pairs: one.pairs, unread: one.unread }))).toEqual([
      { line: 3, pairs: [{ key: 'teams.edit', symbol: 'pencil' }], unread: false },
      { line: 4, pairs: [{ key: 'review.approve', symbol: 'check' }], unread: false },
    ])
  })

  it('pairs a choice of word with the same choice of symbol, and only the same one', () => {
    const { actions } = buttonsIn(
      screenAt,
      [
        "import { ActionButton } from '../components/ActionButton'",
        "import { SYMBOL } from '../app/actionSymbol'",
        "const a = <ActionButton symbol={open ? SYMBOL.up : SYMBOL.down} word={t(open ? 'verification.foldCard' : 'verification.openCard')} />",
        "const b = <ActionButton symbol={(open ? SYMBOL.up : SYMBOL.down)} word={open ? t('verification.foldCard') : t('verification.openCard')} />",
        "const c = <ActionButton symbol={shut ? SYMBOL.up : SYMBOL.down} word={t(open ? 'verification.foldCard' : 'verification.openCard')} />",
      ].join('\n'),
    )

    const read = [
      { key: 'verification.foldCard', symbol: 'up' },
      { key: 'verification.openCard', symbol: 'down' },
    ]

    expect(actions.map((one) => one.pairs)).toEqual([read, read, []])
    expect(actions.map((one) => one.unread)).toEqual([false, false, true])
  })

  it('says it cannot read a word or a symbol it was not written to read', () => {
    const { actions } = buttonsIn(
      screenAt,
      [
        "import { ActionButton } from '../components/ActionButton'",
        "import { SYMBOL } from '../app/actionSymbol'",
        'const a = <ActionButton symbol={SYMBOL.cross} word={label} />',
        "const b = <ActionButton symbol={mine.cross} word={t('event.delete')} />",
        "const c = <ActionButton symbol={SYMBOL.cross} word={t(key)} />",
        "const d = <ActionButton symbol={SYMBOL.cross} word={t()} />",
        'const e = <ActionButton word={t("event.delete")} />',
        "const f = <ActionButton symbol={SYMBOL.cross} />",
        "const g = <ActionButton symbol={SYMBOL.cross} word={t(open ? 'a' : key)} />",
        "const h = <ActionButton symbol={open ? SYMBOL.up : other} word={t(open ? 'a' : 'b')} />",
      ].join('\n'),
    )

    expect(actions.map((one) => one.unread)).toEqual(Array(8).fill(true))
  })

  it('does not take a component of the same name from somewhere else for this one', () => {
    const { actions } = buttonsIn(
      screenAt,
      [
        "import { ActionButton } from './elsewhere'",
        "import Default from '../components/ActionButton'",
        "import * as All from '../components/ActionButton'",
        "import '../components/ActionButton.css'",
        "import { Link as ActionLink } from 'react-router'",
        "const a = <ActionButton symbol={SYMBOL.cross} word={t('event.delete')} />",
      ].join('\n'),
    )

    expect(actions).toEqual([])
  })

  it('reads the text of a bare button, of a link styled as one, and not of a plain link', () => {
    const { bare } = buttonsIn(
      screenAt,
      [
        "const a = <button type=\"button\">{t('event.edit')}</button>",
        "const b = <Link className=\"button button--secondary\" to=\"/\">{t('teams.edit')}</Link>",
        "const c = <a className=\"button\" href=\"/\">{(t('event.copy'))}</a>",
        "const d = <Link className=\"nav\" to=\"/\">{t('shell.home')}</Link>",
        "const e = <Link className={look} to=\"/\">{t('shell.join')}</Link>",
        "const e2 = <Link className={waiting ? 'button shell__guest--waiting' : 'button'} to=\"/\">{t('shell.signIn')}</Link>",
        "const f = <button>{t(shown ? 'verification.foldCard' : 'verification.openCard')}</button>",
        "const g = <button>{label}{t(key)}{t()}</button>",
        '<button>{}</button>',
        '<button aria-label="x">×</button>',
        '<Link className="button" to="/">✎</Link>',
        '<button>2</button>',
        "<button>+ {t('leagueResults.addRow')}</button>",
        '<Link className="nav" to="/">›</Link>',
      ].join('\n'),
    )

    expect(bare.map((one) => ({ line: one.line, keys: one.keys, glyphs: one.glyphs }))).toEqual([
      { line: 1, keys: ['event.edit'], glyphs: [] },
      { line: 2, keys: ['teams.edit'], glyphs: [] },
      { line: 3, keys: ['event.copy'], glyphs: [] },
      { line: 6, keys: ['shell.signIn'], glyphs: [] },
      { line: 7, keys: ['verification.foldCard', 'verification.openCard'], glyphs: [] },
      { line: 10, keys: [], glyphs: ['×'] },
      { line: 11, keys: [], glyphs: ['✎'] },
      { line: 13, keys: ['leagueResults.addRow'], glyphs: [] },
    ])
  })
})
