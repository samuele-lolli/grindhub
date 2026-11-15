'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useI18n } from '@/i18n';
import styles from '../legal.module.css';

/**
 * PrivacyPolicyPage — Complete GDPR (EU 2016/679) & ePrivacy compliance notice.
 * Covers Data Controller, Legal Bases (Art. 6), Technical Cookies & LocalStorage,
 * Sub-Processors, RLS & Security Isolation, Retention, and Arts. 15-22 Rights.
 */
export default function PrivacyPolicyPage() {
  const { locale } = useI18n();
  const isIt = locale === 'it';

  return (
    <div className={styles.container}>
      <div style={{ marginBottom: '24px' }}>
        <Link
          href="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 16px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-glass)',
            border: '1px solid var(--border-primary)',
            color: 'var(--text-secondary)',
            fontSize: '13px',
            textDecoration: 'none',
            fontWeight: 600,
          }}
        >
          <ArrowLeft size={16} />
          {isIt ? 'Torna a GrindHub' : 'Back to GrindHub'}
        </Link>
      </div>

      <h1 className={styles.title}>{isIt ? 'Informativa sulla Privacy' : 'Privacy Policy'}</h1>
      <span className={styles.lastUpdated}>
        {isIt ? 'Ultimo aggiornamento: Novembre 2026' : 'Last updated: November 2026'}
      </span>

      <div className={styles.content}>
        {isIt ? (
          <>
            <p>
              Benvenuto su <strong>GrindHub</strong>. La tutela dei tuoi dati personali è una priorità architetturale della piattaforma. La presente Informativa sulla Privacy è redatta ai sensi degli artt. 13 e 14 del Regolamento (UE) 2016/679 (<strong>GDPR</strong>) e della Direttiva 2002/58/CE (<strong>ePrivacy</strong>) e descrive in modo trasparente come raccogliamo, proteggiamo e gestiamo i tuoi dati personali.
            </p>

            <h2>1. Titolare del Trattamento e Ambito</h2>
            <p>
              Il Titolare del Trattamento per i dati trattati tramite l&apos;applicazione web GrindHub è l&apos;operatore della piattaforma (contattabile all&apos;indirizzo <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a>). Puoi inoltre esercitare autonomamente i tuoi principali diritti GDPR (esportazione completa ed eliminazione irreversibile dell&apos;account) in qualsiasi momento direttamente dall&apos;interno dell&apos;app senza alcuna richiesta manuale.
            </p>

            <h2>2. Tipologie di Dati Raccolti</h2>
            <p>Applichiamo rigorosamente il principio di minimizzazione dei dati (Art. 5 GDPR):</p>
            <ul>
              <li>
                <strong>Dati di Autenticazione (Google OAuth 2.0):</strong> indirizzo email, nome visualizzato, URL avatar del profilo Google e identificativo univoco (UUID) assegnato da Supabase Auth. GrindHub non riceve né memorizza mai la tua password Google.
              </li>
              <li>
                <strong>Dati Contabili e Telemetria Poker MTT:</strong> sessioni di torneo registrate (buy-in, incassi, numero di tornei, ITM, durata, poker room, note), conti bankroll multi-piattaforma, ledger delle transazioni (<code>deposit</code>, <code>withdrawal</code>, <code>session_result</code>, <code>transfer</code>, <code>adjustment</code>) e obiettivi di carriera (<code>goals</code>).
              </li>
              <li>
                <strong>Dati di Profilo e Community Social:</strong> campi di profilo impostati dall&apos;utente (<code>username</code>, <code>bio</code>, paese, stake principale, room frequentate, anni di esperienza), post social, commenti, kudos e connessioni/follower.
              </li>
            </ul>

            <h2>3. Base Giuridica del Trattamento (Art. 6 GDPR)</h2>
            <ul>
              <li>
                <strong>Esecuzione del contratto / erogazione del servizio (Art. 6(1)(b) GDPR):</strong> trattamento necessario per autenticarti e far funzionare il registro bankroll, il tracker delle sessioni MTT, il calcolo degli indicatori statistici e la gestione degli obiettivi.
              </li>
              <li>
                <strong>Consenso esplicito opt-in (Art. 6(1)(a) GDPR):</strong> pubblicazione volontaria delle tue metriche su scheda pubblica o Feed Social tramite i toggle granulari (<code>showProfit</code>, <code>showROI</code>, <code>showITM</code>, <code>showVolume</code>, <code>showAvgBuyIn</code>, <code>showHourlyRate</code>, <code>showCurrentStreak</code>, <code>showBiggestWin</code>, <code>autoShareGoals</code>, <code>autoShareSessions</code>), revocabili in qualsiasi momento in <strong>Impostazioni &gt; Privacy</strong>.
              </li>
              <li>
                <strong>Legittimo interesse (Art. 6(1)(f) GDPR):</strong> protezione integrità del ledger, prevenzione abusi, sicurezza informatica e isolamento dei dati tramite Row-Level Security (RLS).
              </li>
            </ul>

            <h2 id="cookies">4. Informativa Cookie Tecnici e LocalStorage (Direttiva ePrivacy)</h2>
            <p>
              GrindHub utilizza <strong>esclusivamente cookie tecnici e chiavi di storage locale strettamente necessarie</strong> all&apos;autenticazione e al corretto funzionamento dell&apos;interfaccia. <strong>Non utilizziamo alcun cookie di profilazione, pubblicità o tracciamento di terze parti</strong> (nessun Google Analytics, nessun Meta Pixel, nessun network pubblicitario).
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
                    <td><code>sb-*-auth-token</code></td>
                    <td>Cookie HTTP / Storage (Supabase SSR)</td>
                    <td>Mantenimento sicuro della sessione autenticata tramite flusso OAuth PKCE e token JWT.</td>
                    <td>Sessione / Refresh Token</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-settings</code></td>
                    <td><code>localStorage</code></td>
                    <td>Preferenze locali dell&apos;interfaccia (valuta EUR/USD/GBP, tema, poker room predefinita, preferenza auto-share).</td>
                    <td>Persistente finché non cancellata</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-locale</code></td>
                    <td><code>localStorage</code></td>
                    <td>Memorizzazione della lingua scelta (Italiano / Inglese).</td>
                    <td>Persistente finché non cancellata</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-cookie-consent</code></td>
                    <td><code>localStorage</code></td>
                    <td>Registra la presa visione dell&apos;informativa cookie per evitare di mostrare nuovamente il banner ad ogni visita.</td>
                    <td>Persistente finché non cancellata</td>
                  </tr>
                  <tr>
                    <td><code>grindhub_demo_welcome_seen_*</code></td>
                    <td><code>sessionStorage</code></td>
                    <td>Evita la riapertura ripetuta del modale introduttivo Demo Mode durante la stessa scheda di navigazione.</td>
                    <td>Chiusura scheda browser</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h2>5. Sicurezza, Isolamento RLS e Sub-Responsabili</h2>
            <ul>
              <li>
                <strong>Isolamento Database (RLS):</strong> ogni tabella relazionale su PostgreSQL applica policy <strong>Row-Level Security (RLS)</strong> basate su <code>auth.uid()</code>. Le modifiche al saldo dei conti bankroll passano attraverso funzioni atomiche <code>SECURITY DEFINER</code> con protezione trigger (<code>trg_protect_bankroll_balance</code>).
              </li>
              <li>
                <strong>Mascheramento Privacy lato Server:</strong> la funzione <code>get_player_public_stats</code> restituisce <code>NULL</code> per qualsiasi statistica non abilitata dall&apos;utente e oscura automaticamente le statistiche quando la Modalità Demo è attiva.
              </li>
              <li>
                <strong>Trasporto &amp; Header di Sicurezza:</strong> traffico cifrato TLS/HTTPS con header <code>Strict-Transport-Security</code> (HSTS), <code>Content-Security-Policy</code> (CSP), <code>X-Frame-Options: DENY</code>, <code>X-Content-Type-Options: nosniff</code>, <code>Referrer-Policy</code> e <code>Permissions-Policy</code>.
              </li>
              <li>
                <strong>Sub-Responsabili del Trattamento:</strong>
                <ul>
                  <li><strong>Supabase Inc.</strong> — Database PostgreSQL e Supabase Auth ospitati su infrastruttura AWS EU (<code>eu-west-1</code>, Irlanda).</li>
                  <li><strong>Vercel Inc.</strong> — Hosting applicativo Next.js e distribuzione Edge.</li>
                  <li><strong>Google Ireland Limited / Google LLC</strong> — Provider di identità per autenticazione Google OAuth 2.0.</li>
                </ul>
              </li>
            </ul>

            <h2>6. Periodo di Conservazione dei Dati</h2>
            <p>
              I tuoi dati personali, le sessioni MTT e le movimentazioni di bankroll sono conservati esclusivamente per il periodo in cui mantieni attivo il tuo account GrindHub. Al momento dell&apos;eliminazione dell&apos;account, tutti i record associati in tutte le 9 tabelle del database vengono eliminati immediatamente e permanentemente tramite vincoli relazionali <code>ON DELETE CASCADE</code>, unitamente ai cookie e allo storage locale del browser.
            </p>

            <h2>7. Diritti dell&apos;Interessato (Artt. 15–22 GDPR)</h2>
            <ul>
              <li>
                <strong>Diritto di Accesso e Portabilità dei Dati (Artt. 15 e 20 GDPR):</strong> scarica in autonomia tutti i tuoi dati in formato leggibile (CSV Sessioni, CSV Registro Bankroll, Backup Completo JSON) da <strong>Impostazioni &gt; Generali &amp; Dati &gt; Portabilità Dati &amp; Backup (GDPR)</strong>.
              </li>
              <li>
                <strong>Diritto alla Cancellazione / Diritto all&apos;Oblio (Art. 17 GDPR):</strong> elimina definitivamente l&apos;intero account (autenticazione Google collegata, profilo, sessioni, conti bankroll, ledger, obiettivi e attività social) da <strong>Impostazioni &gt; Privacy &gt; Zona Pericolosa</strong> digitando <code>ELIMINA</code>.
              </li>
              <li>
                <strong>Diritto di Rettifica, Limitazione e Reclamo (Artt. 16, 18, 77 GDPR):</strong> puoi modificare i tuoi dati direttamente nell&apos;app e hai il diritto di proporre reclamo all&apos;autorità di controllo competente (in Italia, il <em>Garante per la protezione dei dati personali</em>).
              </li>
            </ul>

            <h2>8. Contatti</h2>
            <p>
              Per qualsiasi richiesta in materia di protezione dei dati o esercizio dei diritti GDPR, scrivi a <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a>.
            </p>

            <div className={styles.footerLinks}>
              <Link href="/terms">Consulta i Termini di Servizio &rarr;</Link>
              <Link href="/">Torna a GrindHub</Link>
            </div>
          </>
        ) : (
          <>
            <p>
              Welcome to <strong>GrindHub</strong>. Protecting your personal data is built directly into our architecture. This Privacy Policy is provided in accordance with Articles 13 and 14 of Regulation (EU) 2016/679 (<strong>GDPR</strong>) and Directive 2002/58/EC (<strong>ePrivacy Directive</strong>) and explains clearly how we collect, secure, and handle your information.
            </p>

            <h2>1. Data Controller &amp; Scope</h2>
            <p>
              The Data Controller for personal data processed via the GrindHub web platform is the GrindHub platform operator (contactable at <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a>). You can also exercise your primary GDPR rights directly inside the application at any time through self-service data export and account erasure controls.
            </p>

            <h2>2. Categories of Personal Data Collected</h2>
            <p>We strictly enforce data minimization principles (Art. 5 GDPR):</p>
            <ul>
              <li>
                <strong>Authentication Data (Google OAuth 2.0):</strong> Email address, display name, Google profile avatar URL, and the unique UUID identifier assigned by Supabase Auth. GrindHub never accesses or stores your Google password.
              </li>
              <li>
                <strong>Poker Accounting &amp; Telemetry Data:</strong> Logged MTT sessions (buy-ins, cashes, tournament count, ITM count, duration, poker rooms, notes), multi-room bankroll accounts, atomic ledger transactions (<code>deposit</code>, <code>withdrawal</code>, <code>session_result</code>, <code>transfer</code>, <code>adjustment</code>), and player goals.
              </li>
              <li>
                <strong>Profile &amp; Community Data:</strong> User-configured profile attributes (<code>username</code>, <code>bio</code>, country, preferred stakes, active rooms, years playing), social feed posts, comments, kudos, and follow relationships.
              </li>
            </ul>

            <h2>3. Legal Basis for Processing (Art. 6 GDPR)</h2>
            <ul>
              <li>
                <strong>Performance of a Contract / Service Provision (Art. 6(1)(b) GDPR):</strong> Necessary to authenticate your session and operate your bankroll ledger, MTT session tracker, performance analytics, and goals engine.
              </li>
              <li>
                <strong>Explicit Opt-In Consent (Art. 6(1)(a) GDPR):</strong> Optional public sharing of performance metrics via granular privacy toggles (<code>showProfit</code>, <code>showROI</code>, <code>showITM</code>, <code>showVolume</code>, <code>showAvgBuyIn</code>, <code>showHourlyRate</code>, <code>showCurrentStreak</code>, <code>showBiggestWin</code>, <code>autoShareGoals</code>, <code>autoShareSessions</code>), revocable anytime in <strong>Settings &gt; Privacy</strong>.
              </li>
              <li>
                <strong>Legitimate Interest (Art. 6(1)(f) GDPR):</strong> Ledger integrity protection, abuse prevention, application security, and strict Row-Level Security (RLS) enforcement.
              </li>
            </ul>

            <h2 id="cookies">4. Technical Cookies &amp; LocalStorage Policy (ePrivacy Directive)</h2>
            <p>
              GrindHub uses <strong>exclusively strictly necessary technical cookies and local browser storage</strong> required for secure authentication and HUD state persistence. We use <strong>ZERO third-party advertising, profiling, or analytics tracking cookies</strong> (no Google Analytics, no Meta Pixel, no ad trackers).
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
                    <td><code>sb-*-auth-token</code></td>
                    <td>HTTP Cookie / Storage (Supabase SSR)</td>
                    <td>Maintains your authenticated OAuth PKCE &amp; JWT session securely across SSR routes and API endpoints.</td>
                    <td>Session / Refresh Token</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-settings</code></td>
                    <td><code>localStorage</code></td>
                    <td>Stores local HUD preferences (currency EUR/USD/GBP, dark theme, default poker room, auto-share preference).</td>
                    <td>Persistent until cleared</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-locale</code></td>
                    <td><code>localStorage</code></td>
                    <td>Remembers your selected interface language (English / Italian).</td>
                    <td>Persistent until cleared</td>
                  </tr>
                  <tr>
                    <td><code>grindhub-cookie-consent</code></td>
                    <td><code>localStorage</code></td>
                    <td>Remembers your acknowledgment of the cookie notice so it does not reappear on every page load.</td>
                    <td>Persistent until cleared</td>
                  </tr>
                  <tr>
                    <td><code>grindhub_demo_welcome_seen_*</code></td>
                    <td><code>sessionStorage</code></td>
                    <td>Prevents re-opening the Demo Mode onboarding modal within the same browser tab session.</td>
                    <td>Browser tab closed</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <h2>5. Security, RLS Isolation &amp; Sub-Processors</h2>
            <ul>
              <li>
                <strong>Database Isolation (RLS):</strong> Every PostgreSQL table enforces strict <strong>Row-Level Security (RLS)</strong> policies scoped to <code>auth.uid()</code>. All bankroll balance mutations go through atomic <code>SECURITY DEFINER</code> functions protected by the database trigger <code>trg_protect_bankroll_balance</code>.
              </li>
              <li>
                <strong>Server-Side Privacy Masking:</strong> The <code>get_player_public_stats</code> RPC returns <code>NULL</code> for any statistic you choose to keep private and automatically masks statistics while Demo Mode is active.
              </li>
              <li>
                <strong>Transport &amp; HTTP Security Headers:</strong> Encrypted HTTPS/TLS transport enforced with <code>Strict-Transport-Security</code> (HSTS), <code>Content-Security-Policy</code> (CSP), <code>X-Frame-Options: DENY</code>, <code>X-Content-Type-Options: nosniff</code>, <code>Referrer-Policy</code>, and <code>Permissions-Policy</code>.
              </li>
              <li>
                <strong>Authorized Sub-Processors:</strong>
                <ul>
                  <li><strong>Supabase Inc.</strong> — PostgreSQL database and Authentication service hosted in AWS EU region (<code>eu-west-1</code>, Ireland).</li>
                  <li><strong>Vercel Inc.</strong> — Next.js web application and Edge runtime hosting.</li>
                  <li><strong>Google Ireland Limited / Google LLC</strong> — Identity provider for Google OAuth 2.0 sign-in.</li>
                </ul>
              </li>
            </ul>

            <h2>6. Data Retention Period</h2>
            <p>
              We retain your profile, MTT session logs, and bankroll ledger strictly for as long as your GrindHub account remains active. Upon account deletion, all associated records across all 9 relational database tables are immediately and permanently erased via <code>ON DELETE CASCADE</code> constraints, alongside auth cookies and browser local storage.
            </p>

            <h2>7. Your GDPR Rights (Articles 15–22)</h2>
            <ul>
              <li>
                <strong>Right of Access &amp; Data Portability (Arts. 15 &amp; 20 GDPR):</strong> Export all your data at any time in standard machine-readable formats (Sessions CSV, Bankroll Ledger CSV, and Complete JSON Account Backup) under <strong>Settings &gt; General &amp; Data &gt; Data Portability &amp; Backups (GDPR)</strong>.
              </li>
              <li>
                <strong>Right to Erasure / Right to be Forgotten (Art. 17 GDPR):</strong> Permanently delete your authentication identity, profile, sessions, bankroll accounts, ledger history, goals, and social data at any time under <strong>Settings &gt; Privacy &gt; Danger Zone</strong> by typing <code>DELETE</code>.
              </li>
              <li>
                <strong>Right to Rectification, Restriction &amp; Complaint (Arts. 16, 18, 77 GDPR):</strong> You may edit your profile and records directly inside the app and have the right to lodge a complaint with your national EU Data Protection Authority (such as the <em>Garante per la protezione dei dati personali</em> in Italy).
              </li>
            </ul>

            <h2>8. Contact Us</h2>
            <p>
              For any privacy question or GDPR request, please contact us at <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a>.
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
