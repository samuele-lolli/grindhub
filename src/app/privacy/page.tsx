'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Globe } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useSettingsStore } from '@/stores/settings-store';
import { LEGAL_CONFIG, hasConfiguredControllerIdentity } from '@/lib/legal-config';
import styles from '../legal.module.css';

/**
 * PrivacyPolicyPage — Complete GDPR (EU 2016/679) & ePrivacy compliance notice.
 * Covers Data Controller, Legal Bases (Art. 6), Mandatory vs. Optional Data,
 * Technical Cookies & LocalStorage, Sub-Processors, Extra-EEA Transfers (DPF/SCCs),
 * RLS & Security Isolation, Retention & Backups, No Automated Profiling, and Arts. 15-22 Rights.
 */
export default function PrivacyPolicyPage() {
  const { locale, setLocale } = useI18n();
  const setLocalSettingsOnly = useSettingsStore((s) => s.setLocalSettingsOnly);
  const isIt = locale === 'it';
  const hasIdentity = hasConfiguredControllerIdentity();

  const toggleLocale = () => {
    const next = isIt ? 'en' : 'it';
    setLocale(next);
    setLocalSettingsOnly({ locale: next });
  };

  return (
    <div className={styles.container}>
      <div className={styles.topBar}>
        <Link href="/" className={styles.backLink}>
          <ArrowLeft size={16} />
          {isIt ? 'Torna a GrindHub' : 'Back to GrindHub'}
        </Link>
        <button
          type="button"
          onClick={toggleLocale}
          className={styles.localeBtn}
          aria-label={isIt ? 'Cambia lingua in Inglese' : 'Switch language to Italian'}
        >
          <Globe size={14} />
          {isIt ? 'IT → EN' : 'EN → IT'}
        </button>
      </div>

      <h1 className={styles.title}>{isIt ? 'Informativa sulla Privacy' : 'Privacy Policy'}</h1>
      <span className={styles.lastUpdated}>
        {isIt ? 'Ultimo aggiornamento: Novembre 2026' : 'Last updated: November 2026'}
      </span>

      <div className={styles.content}>
        {isIt ? (
          <>
            <p>
              Benvenuto su <strong>GrindHub</strong>. La tutela dei tuoi dati personali è integrata a livello architetturale nella piattaforma. La presente Informativa sulla Privacy è redatta ai sensi degli artt. 13 e 14 del Regolamento (UE) 2016/679 (<strong>GDPR</strong>), della Direttiva 2002/58/CE (<strong>ePrivacy</strong>) e delle Linee Guida Cookie del Garante italiano (10 giugno 2021).
            </p>

            <h2>1. Titolare del Trattamento e Informazioni Legali (Art. 13 GDPR &amp; D.Lgs. 70/2003)</h2>
            <p>
              Il Titolare del Trattamento dei dati personali raccolti tramite la piattaforma web <strong>GrindHub</strong> (operante in Italia, Unione Europea) è:
            </p>
            <ul>
              <li>
                <strong>Titolare / Prestatore del Servizio:</strong>{' '}
                {hasIdentity
                  ? LEGAL_CONFIG.controllerName
                  : 'Gestore indipendente della piattaforma GrindHub (configurare NEXT_PUBLIC_LEGAL_CONTROLLER_NAME prima del lancio pubblico)'}
              </li>
              <li>
                <strong>Sede Legale / Domicilio:</strong>{' '}
                {LEGAL_CONFIG.controllerAddress || 'Italia, Unione Europea (configurare NEXT_PUBLIC_LEGAL_CONTROLLER_ADDRESS)'}
              </li>
              {LEGAL_CONFIG.controllerTaxId && (
                <li>
                  <strong>Partita IVA / C.F.:</strong> {LEGAL_CONFIG.controllerTaxId}
                </li>
              )}
              {LEGAL_CONFIG.controllerPec && (
                <li>
                  <strong>PEC:</strong> {LEGAL_CONFIG.controllerPec}
                </li>
              )}
              <li>
                <strong>Email Privacy &amp; Segnalazioni (GDPR / DSA Art. 16):</strong>{' '}
                <a href={`mailto:${LEGAL_CONFIG.privacyEmail}`}>{LEGAL_CONFIG.privacyEmail}</a>
              </li>
              <li>
                <strong>Regione di Elaborazione Primaria:</strong> {LEGAL_CONFIG.hostingRegionLabelIt}
              </li>
            </ul>
            <p>
              Puoi esercitare autonomamente i tuoi principali diritti GDPR (esportazione completa, opt-out dalla directory pubblica ed eliminazione irreversibile dell&apos;account) direttamente dall&apos;interno dell&apos;app senza alcuna richiesta manuale.
            </p>

            <h2>2. Tipologie di Dati Raccolti e Natura del Conferimento (Art. 13(2)(e) GDPR)</h2>
            <p>Applichiamo rigorosamente il principio di minimizzazione e Privacy by Default (Artt. 5 e 25 GDPR):</p>
            <ul>
              <li>
                <strong>Dati di Autenticazione Obbligatori (Google OAuth 2.0):</strong> indirizzo email (conservato esclusivamente in Supabase Auth, mai esposto sul profilo pubblico né usato come username predefinito) e identificativo univoco (UUID). Per tutelare la tua riservatezza alla registrazione (<strong>Privacy by Default</strong>), il profilo pubblico viene creato con un handle pseudonimo (<code>grinder_xxxxxx</code>) senza copiare automaticamente il tuo nome reale o la tua foto Google fino a una tua eventuale modifica volontaria. Il conferimento tramite Google OAuth e la conferma dell&apos;età (18+) sono <strong>necessari</strong> per creare e proteggere il tuo account; GrindHub non riceve né memorizza mai la tua password Google.
              </li>
              <li>
                <strong>Dati Contabili e Telemetria Poker MTT (Inseriti dall&apos;Utente):</strong> sessioni di torneo registrate (buy-in, incassi, numero di tornei, ITM, durata, poker room, note), conti bankroll multi-piattaforma, ledger delle transazioni (<code>deposit</code>, <code>withdrawal</code>, <code>session_result</code>, <code>transfer</code>, <code>adjustment</code>) e obiettivi di carriera (<code>goals</code>).
              </li>
              <li>
                <strong>Impostazioni Private e Dati Facoltativi di Profilo / Community:</strong> configurazioni private isolate nella tabella <code>user_private_config</code> (preferenze interfaccia, toggle privacy, stato Demo Mode, date trofei, timestamp accettazione termini), campi pubblici facoltativi di profilo (<code>username</code>, <code>bio</code>, paese, stake principale, room frequentate, anni di esperienza, valuta di visualizzazione), post social, commenti, kudos, connessioni/follower, blocchi utente (<code>user_blocks</code>) e segnalazioni di moderazione (<code>content_reports</code>). Il conferimento dei campi di profilo facoltativi e la partecipazione alla community sono completamente volontari.
              </li>
            </ul>

            <h2>3. Base Giuridica del Trattamento e Revoca del Consenso (Art. 6 e Art. 7(3) GDPR)</h2>
            <ul>
              <li>
                <strong>Esecuzione del contratto / erogazione del servizio (Art. 6(1)(b) GDPR):</strong> trattamento necessario per autenticarti e far funzionare il registro bankroll, il tracker delle sessioni MTT, il calcolo degli indicatori statistici e la gestione degli obiettivi.
              </li>
              <li>
                <strong>Consenso esplicito opt-in e controlli granulari (Art. 6(1)(a) &amp; Art. 25 Privacy by Default):</strong> le 4 metriche monetarie sensibili (<code>showProfit</code>, <code>showAvgBuyIn</code>, <code>showHourlyRate</code>, <code>showBiggestWin</code>) e la condivisione automatica (<code>autoShareGoals</code>, <code>autoShareSessions</code>) sono <strong>disattivate per impostazione predefinita</strong> (opt-in esplicito). Le 4 metriche aggregate non monetarie (<code>showROI</code>, <code>showITM</code>, <code>showVolume</code>, <code>showCurrentStreak</code>) sono revocabili in qualsiasi momento in <strong>Impostazioni &gt; Privacy</strong>. La revoca del consenso non pregiudica la liceità del trattamento basato sul consenso prestato prima della revoca (Art. 7(3) GDPR).
              </li>
              <li>
                <strong>Legittimo interesse (Art. 6(1)(f) GDPR):</strong> protezione dell&apos;integrità del ledger, prevenzione abusi/spam, sicurezza informatica e isolamento dei dati tramite Row-Level Security (RLS).
              </li>
            </ul>

            <h2 id="cookies">4. Informativa Cookie Tecnici e LocalStorage (Direttiva ePrivacy &amp; Garante 2021)</h2>
            <p>
              GrindHub utilizza <strong>esclusivamente cookie tecnici e chiavi di storage locale strettamente necessarie</strong> all&apos;autenticazione e al corretto funzionamento dell&apos;interfaccia. <strong>Non utilizziamo alcun cookie di profilazione, pubblicità o tracciamento di terze parti</strong> (nessun Google Analytics, nessun Meta Pixel, nessun network pubblicitario). Pertanto, ai sensi della Direttiva ePrivacy e delle Linee Guida del Garante, non è richiesto alcun consenso preventivo di tracciamento.
            </p>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Chiave / Cookie</th>
                    <th>Tipologia</th>
                    <th>Finalità Tecnica</th>
                    <th>Durata</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><code>sb-*-auth-token</code> &amp; <code>sb-*-auth-token-code-verifier</code></td>
                    <td>Cookie HTTP / Storage (Supabase SSR)</td>
                    <td>Mantenimento sicuro della sessione autenticata JWT e verifica temporanea dello scambio OAuth 2.0 PKCE.</td>
                    <td>Sessione / Refresh Token (code-verifier: pochi minuti)</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-settings</code></td>
                    <td><code>localStorage</code></td>
                    <td>Preferenze locali dell&apos;interfaccia (valuta EUR/USD/GBP, tema, poker room predefinita, preferenza auto-share).</td>
                    <td>Persistente finché non cancellata / logout</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-locale</code></td>
                    <td><code>localStorage</code></td>
                    <td>Memorizzazione della lingua scelta (Italiano / Inglese).</td>
                    <td>Persistente finché non cancellata / logout</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-cookie-consent</code></td>
                    <td><code>localStorage</code></td>
                    <td>Registra la presa visione dell&apos;informativa tecnica sui cookie per evitare di mostrare nuovamente il banner.</td>
                    <td>Persistente finché non cancellata</td>
                  </tr>
                  <tr>
                    <td><code>grindhub_demo_welcome_seen_*</code></td>
                    <td><code>localStorage</code></td>
                    <td>Evita la riapertura ripetuta del modale introduttivo Demo Mode tra schede diverse dello stesso utente.</td>
                    <td>Persistente finché non cancellata / logout / wipe demo</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h2>5. Security, Isolamento RLS, Sub-Responsabili e Trasferimenti Extra-SEE</h2>
            <ul>
              <li>
                <strong>Isolamento Database (RLS) &amp; Configurazione Privata:</strong> tutte le tabelle PostgreSQL applicano policy <strong>Row-Level Security (RLS)</strong> basate su <code>auth.uid()</code>. Le impostazioni private risiedono nella tabella dedicata <code>user_private_config</code> (accessibile esclusivamente al proprietario), separata dai campi pubblici di <code>profiles</code>. Le funzioni helper interne di sicurezza risiedono nello schema non esposto <code>private</code>. Tutte le scritture sul saldo e sul ledger passano attraverso funzioni atomiche <code>SECURITY INVOKER</code> protette dai trigger database <code>trg_protect_bankroll_balance</code> e <code>trg_protect_bankroll_transactions</code>.
              </li>
              <li>
                <strong>Mascheramento Privacy lato Server &amp; Opt-Out Directory:</strong> le funzioni <code>SECURITY DEFINER</code> di sola lettura (<code>get_player_public_stats</code>, <code>get_community_leaderboard</code>, <code>fetch_social_feed</code>) applicano dinamicamente le tue scelte di privacy anche sui post storici, restituiscono <code>NULL</code> per qualsiasi statistica privata, escludono automaticamente gli account in Modalità Demo o gli utenti bloccati e verificano l&apos;esistenza dell&apos;account (<code>private.is_active_user()</code>). Puoi inoltre disattivare in qualsiasi momento la visibilità in Scopri e Classifica da <strong>Impostazioni &gt; Privacy</strong>.
              </li>
              <li>
                <strong>Trasporto &amp; Header di Sicurezza:</strong> traffico cifrato TLS/HTTPS con header <code>Strict-Transport-Security</code> (HSTS), <code>Content-Security-Policy</code> (CSP) vincolata all&apos;origine dedicata del database, <code>X-Frame-Options: DENY</code>, <code>X-Content-Type-Options: nosniff</code>, <code>Referrer-Policy</code>, <code>Cross-Origin-Opener-Policy</code> e <code>Permissions-Policy</code>.
              </li>
              <li>
                <strong>Sub-Responsabili e Fornitori Esterni:</strong>
                <ul>
                  <li><strong>Supabase Inc.</strong> — Database PostgreSQL e Supabase Auth ospitati su infrastruttura AWS EU (<code>eu-west-1</code>, Irlanda).</li>
                  <li><strong>Vercel Inc.</strong> — Hosting applicativo Next.js e funzioni server ancorate in regione UE (<code>fra1</code>, Francoforte).</li>
                  <li><strong>Google Ireland Limited / Google LLC</strong> — Provider di identità per autenticazione Google OAuth 2.0 (e avatar Google <code>lh3.googleusercontent.com</code> se scelto volontariamente dall&apos;utente).</li>
                  <li><strong>Avatar Predefiniti Self-Hosted (<code>/avatars/*.svg</code>)</strong> — Gli avatar predefiniti di GrindHub sono serviti direttamente dal nostro dominio senza chiamate a terze parti (eventuali avatar legacy su <code>api.dicebear.com</code> restano compatibili in sola lettura).</li>
                </ul>
              </li>
              <li>
                <strong>Trasferimenti Internazionali di Dati Extra-SEE (Capo V GDPR, Artt. 44–49):</strong> il database applicativo è ospitato nell&apos;Unione Europea (AWS Irlanda, <code>eu-west-1</code>). Tuttavia, alcuni fornitori con sede o infrastruttura globale negli Stati Uniti (Vercel Inc., Google LLC, Supabase Inc.) possono trattare metadati tecnici o richieste di autenticazione al di fuori dello Spazio Economico Europeo. Tali trasferimenti avvengono esclusivamente sulla base di adeguate garanzie ai sensi del Capo V GDPR, tra cui la decisione di adeguatezza <strong>EU–U.S. Data Privacy Framework (DPF)</strong> e/o le <strong>Clausole Contrattuali Tipo (SCC)</strong> approvate dalla Commissione Europea (Decisione 2021/914).
              </li>
            </ul>

            <h2>6. Periodo di Conservazione dei Dati e Backup</h2>
            <p>
              I tuoi dati personali, le sessioni MTT, le movimentazioni di bankroll e l&apos;attività community sono conservati esclusivamente per il periodo in cui mantieni attivo il tuo account GrindHub. Al momento dell&apos;eliminazione dell&apos;account, tutte le sessioni attive vengono revocate globalmente, tutti i record associati in tutte le 12 tabelle del database live vengono eliminati <strong>immediatamente e permanentemente</strong> tramite vincoli relazionali <code>ON DELETE CASCADE</code>, e i cookie di autenticazione insieme allo storage locale/di sessione del browser vengono azzerati. Eventuali copie di backup infrastrutturali cifrate (Supabase) e log tecnici/di sicurezza effimeri (Vercel/Supabase) scadono automaticamente al termine del loro breve ciclo fisso di rotazione (7–30 giorni).
            </p>

            <h2>7. Diritti dell&apos;Interessato (Artt. 15–22 GDPR) e Assenza di Profilazione Automatizzata</h2>
            <ul>
              <li>
                <strong>Diritto di Accesso e Portabilità dei Dati (Artt. 15 e 20 GDPR):</strong> scarica in autonomia tutti i tuoi dati in formato strutturato e leggibile (CSV Sessioni, CSV Registro Bankroll, Backup Completo JSON comprendente email di autenticazione Google OAuth, profilo, impostazioni private, sessioni, conti bankroll, ledger, obiettivi e attività social completa: post, commenti, kudos, connessioni e utenti bloccati) da <strong>Impostazioni &gt; Generali &amp; Dati &gt; Portabilità Dati &amp; Backup (GDPR)</strong>.
              </li>
              <li>
                <strong>Diritto alla Cancellazione / Diritto all&apos;Oblio (Art. 17 GDPR):</strong> elimina definitivamente l&apos;intero account (identità Google collegata, profilo, impostazioni private, sessioni, conti bankroll, ledger, obiettivi e attività social) da <strong>Impostazioni &gt; Privacy &gt; Zona Pericolosa</strong> digitando <code>ELIMINA</code>.
              </li>
              <li>
                <strong>Diritto di Rettifica, Limitazione e Opposizione (Artt. 16, 18 e 21 GDPR):</strong> puoi rettificare i tuoi dati in ogni momento nell&apos;app, chiedere la limitazione del trattamento e <strong>opporti in qualsiasi momento (Art. 21 GDPR)</strong> al trattamento basato sul legittimo interesse scrivendo a <a href={`mailto:${LEGAL_CONFIG.privacyEmail}`}>{LEGAL_CONFIG.privacyEmail}</a>.
              </li>
              <li>
                <strong>Assenza di Processi Decisionali Automatizzati o Profilazione (Art. 13(2)(f) e Art. 22 GDPR):</strong> GrindHub <strong>non</strong> effettua processi decisionali unicamente automatizzati né attività di profilazione commerciale o comportamentale che producano effetti giuridici o incidano significativamente sull&apos;utente.
              </li>
              <li>
                <strong>Diritto di Reclamo (Art. 77 GDPR):</strong> hai il diritto di proporre reclamo all&apos;autorità di controllo competente del tuo Stato membro UE (in Italia, il <em>Garante per la protezione dei dati personali</em>, <a href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">garanteprivacy.it</a>).
              </li>
            </ul>

            <h2>8. Contatti</h2>
            <p>
              Per qualsiasi richiesta in materia di protezione dei dati, esercizio dei diritti GDPR o informazioni sulle garanzie di trasferimento extra-SEE, scrivi a <a href={`mailto:${LEGAL_CONFIG.privacyEmail}`}>{LEGAL_CONFIG.privacyEmail}</a>.
            </p>

            <div className={styles.footerLinks}>
              <Link href="/terms">Consulta i Termini di Servizio &rarr;</Link>
              <Link href="/">Torna a GrindHub</Link>
            </div>
          </>
        ) : (
          <>
            <p>
              Welcome to <strong>GrindHub</strong>. Protecting your personal data is built directly into our architecture. This Privacy Policy is provided in accordance with Articles 13 and 14 of Regulation (EU) 2016/679 (<strong>GDPR</strong>), Directive 2002/58/EC (<strong>ePrivacy Directive</strong>), and the Italian Garante Cookie Guidelines (10 June 2021).
            </p>

            <h2>1. Data Controller &amp; Legal Operator Information (Art. 13 GDPR &amp; D.Lgs. 70/2003)</h2>
            <p>
              The Data Controller responsible for personal data processed via the <strong>GrindHub</strong> web platform (established in Italy, European Union) is:
            </p>
            <ul>
              <li>
                <strong>Data Controller / Service Provider:</strong>{' '}
                {hasIdentity
                  ? LEGAL_CONFIG.controllerName
                  : 'Independent Operator of GrindHub (set NEXT_PUBLIC_LEGAL_CONTROLLER_NAME before public commercial launch)'}
              </li>
              <li>
                <strong>Registered Office / Address:</strong>{' '}
                {LEGAL_CONFIG.controllerAddress || 'Italy, European Union (set NEXT_PUBLIC_LEGAL_CONTROLLER_ADDRESS)'}
              </li>
              {LEGAL_CONFIG.controllerTaxId && (
                <li>
                  <strong>VAT / Tax ID:</strong> {LEGAL_CONFIG.controllerTaxId}
                </li>
              )}
              {LEGAL_CONFIG.controllerPec && (
                <li>
                  <strong>Certified Email (PEC):</strong> {LEGAL_CONFIG.controllerPec}
                </li>
              )}
              <li>
                <strong>Privacy &amp; Legal Contact (GDPR / EU DSA Art. 16):</strong>{' '}
                <a href={`mailto:${LEGAL_CONFIG.privacyEmail}`}>{LEGAL_CONFIG.privacyEmail}</a>
              </li>
              <li>
                <strong>Primary Processing Region:</strong> {LEGAL_CONFIG.hostingRegionLabelEn}
              </li>
            </ul>
            <p>
              You can exercise your primary GDPR rights directly inside the application at any time through self-service data export, directory opt-out, and irreversible account erasure controls.
            </p>

            <h2>2. Categories of Personal Data Collected &amp; Provision Nature (Art. 13(2)(e) GDPR)</h2>
            <p>We strictly enforce data minimization and Privacy-by-Default principles (Arts. 5 &amp; 25 GDPR):</p>
            <ul>
              <li>
                <strong>Mandatory Authentication Data (Google OAuth 2.0):</strong> Email address (stored strictly in Supabase Auth, never exposed on public profiles or used as a default username) and unique UUID identifier. To protect your privacy on sign-up (<strong>Privacy by Default</strong>), your public profile starts with a pseudonymous handle (<code>grinder_xxxxxx</code>) and initials/local SVG avatar without automatically exposing your real Google full name or photo unless you voluntarily update your profile. Completing Google OAuth and 18+ confirmation is <strong>contractually required</strong> to create an account; GrindHub never accesses or stores your Google password.
              </li>
              <li>
                <strong>Poker Accounting &amp; Telemetry Data (User-Entered):</strong> Logged MTT sessions (buy-ins, cashes, tournament count, ITM count, duration, poker rooms, notes), multi-room bankroll accounts, atomic ledger transactions (<code>deposit</code>, <code>withdrawal</code>, <code>session_result</code>, <code>transfer</code>, <code>adjustment</code>), and player goals.
              </li>
              <li>
                <strong>Private Settings &amp; Optional Community Data:</strong> Private preferences isolated in <code>user_private_config</code> (UI preferences, privacy toggles, Demo Mode state, achievement timestamps, terms acceptance timestamp), optional public profile fields (<code>username</code>, <code>bio</code>, country, preferred stakes, active rooms, years playing, display currency), social feed posts, comments, kudos, follow relationships, user blocks (<code>user_blocks</code>), and moderation reports (<code>content_reports</code>). Filling optional profile fields or participating in the community is entirely voluntary.
              </li>
            </ul>

            <h2>3. Legal Basis for Processing &amp; Consent Withdrawal (Art. 6 &amp; Art. 7(3) GDPR)</h2>
            <ul>
              <li>
                <strong>Performance of a Contract / Service Provision (Art. 6(1)(b) GDPR):</strong> Necessary to authenticate your session and operate your bankroll ledger, MTT session tracker, performance analytics, and goals engine.
              </li>
              <li>
                <strong>Explicit Opt-In Consent &amp; Granular Controls (Art. 6(1)(a) &amp; Art. 25 Privacy by Default):</strong> The 4 sensitive monetary metrics (<code>showProfit</code>, <code>showAvgBuyIn</code>, <code>showHourlyRate</code>, <code>showBiggestWin</code>) as well as auto-sharing (<code>autoShareGoals</code>, <code>autoShareSessions</code>) are <strong>OFF by default</strong> (explicit opt-in). The 4 non-monetary aggregate community metrics (<code>showROI</code>, <code>showITM</code>, <code>showVolume</code>, <code>showCurrentStreak</code>) can be toggled off or revoked at any time under <strong>Settings &gt; Privacy</strong>. Withdrawing consent does not affect the lawfulness of processing carried out prior to withdrawal (Art. 7(3) GDPR).
              </li>
              <li>
                <strong>Legitimate Interest (Art. 6(1)(f) GDPR):</strong> Ledger integrity protection, abuse/spam prevention, application security, and strict Row-Level Security (RLS) enforcement.
              </li>
            </ul>

            <h2 id="cookies">4. Technical Cookies &amp; LocalStorage Policy (ePrivacy Directive)</h2>
            <p>
              GrindHub uses <strong>exclusively strictly necessary technical cookies and local browser storage</strong> required for secure authentication and HUD state persistence. We use <strong>ZERO third-party advertising, profiling, or analytics tracking cookies</strong> (no Google Analytics, no Meta Pixel, no ad trackers). Under the ePrivacy Directive and EU supervisory guidance, strictly technical storage does not require advertising/tracking consent.
            </p>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Key / Cookie</th>
                    <th>Storage Type</th>
                    <th>Technical Purpose</th>
                    <th>Retention</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><code>sb-*-auth-token</code> &amp; <code>sb-*-auth-token-code-verifier</code></td>
                    <td>HTTP Cookie / Storage (Supabase SSR)</td>
                    <td>Maintains your authenticated JWT session across SSR routes/APIs and verifies temporary OAuth 2.0 PKCE exchange.</td>
                    <td>Session / Refresh Token (code-verifier: a few minutes)</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-settings</code></td>
                    <td><code>localStorage</code></td>
                    <td>Stores local HUD preferences (currency EUR/USD/GBP, dark theme, default poker room, auto-share preference).</td>
                    <td>Persistent until cleared / sign-out</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-locale</code></td>
                    <td><code>localStorage</code></td>
                    <td>Remembers your selected interface language (English / Italian).</td>
                    <td>Persistent until cleared / sign-out</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-cookie-consent</code></td>
                    <td><code>localStorage</code></td>
                    <td>Remembers your acknowledgment of the technical cookie notice so it does not reappear on every page load.</td>
                    <td>Persistent until cleared</td>
                  </tr>
                  <tr>
                    <td><code>grindhub_demo_welcome_seen_*</code></td>
                    <td><code>localStorage</code></td>
                    <td>Prevents re-opening the Demo Mode onboarding modal across tabs for the same user.</td>
                    <td>Persistent until cleared / sign-out / demo wipe</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h2>5. Security, RLS Isolation, Sub-Processors &amp; International Transfers</h2>
            <ul>
              <li>
                <strong>Database Isolation (RLS) &amp; Private Config Separation:</strong> All PostgreSQL tables enforce strict <strong>Row-Level Security (RLS)</strong> policies scoped to <code>auth.uid()</code>. Private settings live in a dedicated <code>user_private_config</code> table (owner-only RLS), separated from public <code>profiles</code> fields, and internal security helper functions live in a non-exposed <code>private</code> schema. All bankroll balance and ledger writes execute through atomic <code>SECURITY INVOKER</code> RPCs guarded by database triggers (<code>trg_protect_bankroll_balance</code> and <code>trg_protect_bankroll_transactions</code>).
              </li>
              <li>
                <strong>Server-Side Privacy Masking &amp; Directory Opt-Out:</strong> Read-only <code>SECURITY DEFINER</code> RPCs (<code>get_player_public_stats</code>, <code>get_community_leaderboard</code>, <code>fetch_social_feed</code>) dynamically redact historical posts according to your current privacy settings, return <code>NULL</code> for hidden stats, exclude Demo Mode or blocked users automatically, and verify active account status (<code>private.is_active_user()</code>). You can also opt out of public community discovery and leaderboards at any time under <strong>Settings &gt; Privacy</strong>.
              </li>
              <li>
                <strong>Transport &amp; HTTP Security Headers:</strong> Encrypted HTTPS/TLS transport enforced with <code>Strict-Transport-Security</code> (HSTS), a pinned <code>Content-Security-Policy</code> (CSP), <code>X-Frame-Options: DENY</code>, <code>X-Content-Type-Options: nosniff</code>, <code>Referrer-Policy</code>, <code>Cross-Origin-Opener-Policy</code>, and <code>Permissions-Policy</code>.
              </li>
              <li>
                <strong>Authorized Sub-Processors &amp; Media Delivery:</strong>
                <ul>
                  <li><strong>Supabase Inc.</strong> — PostgreSQL database and Authentication service hosted in AWS EU region (<code>eu-west-1</code>, Ireland).</li>
                  <li><strong>Vercel Inc.</strong> — Next.js web application and server functions pinned to EU region (<code>fra1</code>, Frankfurt).</li>
                  <li><strong>Google Ireland Limited / Google LLC</strong> — Identity provider for Google OAuth 2.0 sign-in (and optional Google profile avatar delivery <code>lh3.googleusercontent.com</code> only if voluntarily restored by the user).</li>
                  <li><strong>Self-Hosted Preset Avatars (<code>/avatars/*.svg</code>)</strong> — Preset avatars are served directly from GrindHub with zero third-party requests (legacy <code>api.dicebear.com</code> avatars remain supported read-only).</li>
                </ul>
              </li>
              <li>
                <strong>Extra-EEA International Data Transfers (GDPR Chapter V, Arts. 44–49):</strong> Our PostgreSQL database is hosted in the European Union (AWS Ireland, <code>eu-west-1</code>). However, certain US-headquartered infrastructure and identity providers (Vercel Inc., Google LLC, Supabase Inc.) may process transient technical metadata or OAuth authentication traffic outside the European Economic Area. Any such transfer relies on Chapter V GDPR safeguards, including the <strong>EU–U.S. Data Privacy Framework (DPF)</strong> adequacy decision and/or the European Commission&apos;s <strong>Standard Contractual Clauses (SCCs, Decision 2021/914)</strong>.
              </li>
            </ul>

            <h2>6. Data Retention Period &amp; Infrastructure Backups</h2>
            <p>
              We retain your profile, MTT session logs, bankroll ledger, and community activity strictly for as long as your GrindHub account remains active. Upon account deletion, active sessions are revoked globally, all associated records across all 12 live relational database tables are <strong>immediately and permanently erased</strong> via <code>ON DELETE CASCADE</code> constraints, and auth cookies plus local/session browser storage are cleared. Encrypted infrastructure disaster-recovery backups (Supabase) and transient edge/security logs (Vercel/Supabase) automatically expire on their short rolling retention cycle (7–30 days).
            </p>

            <h2>7. Your GDPR Rights (Articles 15–22) &amp; No Automated Profiling</h2>
            <ul>
              <li>
                <strong>Right of Access &amp; Data Portability (Arts. 15 &amp; 20 GDPR):</strong> Export all your data at any time in standard machine-readable formats (Sessions CSV, Bankroll Ledger CSV, and Complete JSON Account Backup covering Google OAuth email, profile, private settings, sessions, bankroll accounts, ledger transactions, goals, and complete social activity: posts, comments, kudos, follows, and blocked users) under <strong>Settings &gt; General &amp; Data &gt; Data Portability &amp; Backups (GDPR)</strong>.
              </li>
              <li>
                <strong>Right to Erasure / Right to be Forgotten (Art. 17 GDPR):</strong> Permanently delete your authentication identity, profile, private settings, sessions, bankroll accounts, ledger history, goals, and social data at any time under <strong>Settings &gt; Privacy &gt; Danger Zone</strong> by typing <code>DELETE</code>.
              </li>
              <li>
                <strong>Right to Rectification, Restriction &amp; Objection (Arts. 16, 18 &amp; 21 GDPR):</strong> You may edit your records directly inside the app, request restriction of processing, and <strong>object at any time (Art. 21 GDPR)</strong> to processing based on legitimate interest by emailing <a href={`mailto:${LEGAL_CONFIG.privacyEmail}`}>{LEGAL_CONFIG.privacyEmail}</a>.
              </li>
              <li>
                <strong>No Automated Decision-Making or Profiling (Art. 13(2)(f) &amp; Art. 22 GDPR):</strong> GrindHub does <strong>not</strong> perform solely automated decision-making or behavioral/commercial profiling that produces legal or similarly significant effects.
              </li>
              <li>
                <strong>Right to Lodge a Complaint (Art. 77 GDPR):</strong> You have the right to lodge a complaint with your national EU Data Protection Authority (such as the <em>Garante per la protezione dei dati personali</em> in Italy, <a href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">garanteprivacy.it</a>).
              </li>
            </ul>

            <h2>8. Contact Us</h2>
            <p>
              For any privacy question, GDPR request, or information about Chapter V transfer safeguards, please contact us at <a href={`mailto:${LEGAL_CONFIG.privacyEmail}`}>{LEGAL_CONFIG.privacyEmail}</a>.
            </p>

            <div className={styles.footerLinks}>
              <Link href="/terms">Read our Terms of Service &rarr;</Link>
              <Link href="/">Back to GrindHub</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
