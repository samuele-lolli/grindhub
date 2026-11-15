'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useI18n } from '@/i18n';
import styles from '../legal.module.css';

/**
 * TermsOfServicePage — Terms of Service, 18+ age requirement,
 * non-gambling accounting disclaimer, data ownership, and liability clauses.
 */
export default function TermsOfServicePage() {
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

      <h1 className={styles.title}>{isIt ? 'Termini di Servizio' : 'Terms of Service'}</h1>
      <span className={styles.lastUpdated}>
        {isIt ? 'Ultimo aggiornamento: Novembre 2026' : 'Last updated: November 2026'}
      </span>

      <div className={styles.content}>
        {isIt ? (
          <>
            <p>
              Ti invitiamo a leggere attentamente i presenti Termini di Servizio (&quot;Termini&quot;) prima di accedere o utilizzare la piattaforma <strong>GrindHub</strong>.
            </p>

            <h2>1. Natura del Servizio ed Esclusione Gioco d&apos;Azzardo</h2>
            <p>
              GrindHub è esclusivamente un software di contabilità personale, tracciamento statistico, gestione bankroll multi-conto e community per giocatori di poker sportivo (MTT). GrindHub <strong>NON è un operatore di gioco d&apos;azzardo</strong>, non offre giochi a soldi veri, non accetta scommesse, non funge da intermediario finanziario o di staking e non detiene né trasferisce fondi reali degli utenti.
            </p>

            <h2>2. Requisito di Età (18+) e Sicurezza dell&apos;Account</h2>
            <p>
              L&apos;utilizzo di GrindHub è riservato esclusivamente a persone di età pari o superiore a <strong>18 anni</strong> (o alla maggiore età legale prevista nella propria giurisdizione). L&apos;accesso avviene tramite Google OAuth 2.0; sei l&apos;unico responsabile della sicurezza del tuo account Google e di ogni attività svolta tramite la tua sessione autenticata.
            </p>

            <h2>3. Accuratezza dei Dati Inseriti e Modalità Demo</h2>
            <p>
              Tutte le metriche statistiche (ROI %, ITM %, ABI, rendimento orario, curve di profitto e saldo giocabile) sono calcolate sulla base delle sessioni, dei depositi, prelievi, trasferimenti e rettifiche inseriti direttamente da te. GrindHub mette a disposizione una Modalità Demo con dati sintetici puramente dimostrativi che puoi azzerare in qualsiasi momento con un click.
            </p>

            <h2>4. Condotta nella Community Social</h2>
            <p>
              Le sezioni Social Feed, Leaderboard e Profili Pubblici consentono la condivisione volontaria dei risultati. È severamente vietato pubblicare contenuti diffamatori, illeciti, molesti, spam o dichiarazioni finanziarie falsificate. GrindHub si riserva il diritto di rimuovere contenuti non conformi o sospendere gli account responsabili di abusi.
            </p>

            <h2>5. Proprietà dei Dati, Esportazione e Chiusura Account</h2>
            <p>
              Mantieni il 100% della proprietà dei dati che registri su GrindHub. Puoi esportare in ogni momento il registro completo in CSV o JSON da <strong>Impostazioni &gt; Generali &amp; Dati</strong> ed eliminare in modo irreversibile il tuo account da <strong>Impostazioni &gt; Privacy &gt; Zona Pericolosa</strong> digitando <code>ELIMINA</code>.
            </p>

            <h2>6. Esclusione di Garanzie e Limitazione di Responsabilità</h2>
            <p>
              GrindHub è fornito &quot;così com&apos;è&quot; (&quot;as-is&quot;) senza garanzie implicite o esplicite di risultato economico. Nei limiti consentiti dalla legge applicabile, GrindHub non è responsabile per perdite ai tavoli da poker, varianza, decisioni di bankroll management o interruzioni di servizi esterni di terze parti.
            </p>

            <div className={styles.footerLinks}>
              <Link href="/privacy">Consulta l&apos;Informativa sulla Privacy &amp; Cookie &rarr;</Link>
              <Link href="/">Torna a GrindHub</Link>
            </div>
          </>
        ) : (
          <>
            <p>
              Please read these Terms of Service (&quot;Terms&quot;) carefully before accessing or using the <strong>GrindHub</strong> platform.
            </p>

            <h2>1. Nature of the Service &amp; Non-Gambling Disclaimer</h2>
            <p>
              GrindHub is strictly a personal accounting, statistical telemetry, multi-account bankroll ledger, and community software tool for tournament poker players (MTT). GrindHub <strong>is NOT a gambling operator</strong>, does not offer real-money games, does not accept wagers, does not provide financial or staking brokerage services, and never holds or transfers user funds.
            </p>

            <h2>2. Age Requirement (18+) &amp; Account Security</h2>
            <p>
              GrindHub is intended strictly for individuals who are at least <strong>18 years of age</strong> (or the legal age of majority in their jurisdiction). Authentication is performed via Google OAuth 2.0, and you are solely responsible for safeguarding your Google credentials and any actions taken through your signed-in session.
            </p>

            <h2>3. Accuracy of User-Entered Data &amp; Demo Mode</h2>
            <p>
              All telemetry metrics (ROI %, ITM %, ABI, hourly rate, equity curves, and playable bankroll balances) depend strictly on the sessions, deposits, withdrawals, transfers, and adjustments you record. Upon onboarding, Demo Mode may populate synthetic sample data for demonstration purposes, which you can permanently wipe with a single click.
            </p>

            <h2>4. Community Conduct &amp; Public Profiles</h2>
            <p>
              Social Feed posts, comments, leaderboards, and public player cards are subject to your privacy settings. You agree not to post unlawful, abusive, harassing, defamatory, spam, or knowingly fabricated content. We reserve the right to remove violating content or suspend accounts engaging in abuse.
            </p>

            <h2>5. Data Ownership, Portability &amp; Account Termination</h2>
            <p>
              You retain full ownership of all data you record on GrindHub. You may export your complete session log and bankroll ledger in CSV or JSON format at any time via <strong>Settings &gt; General &amp; Data</strong>, and permanently erase your account via <strong>Settings &gt; Privacy &gt; Danger Zone</strong> by typing <code>DELETE</code>.
            </p>

            <h2>6. Disclaimer of Warranties &amp; Limitation of Liability</h2>
            <p>
              GrindHub is provided on an &quot;as-is&quot; basis. To the fullest extent permitted by applicable law, GrindHub disclaims liability for poker table losses, variance, bankroll decisions, or outages of third-party poker platforms or infrastructure providers.
            </p>

            <div className={styles.footerLinks}>
              <Link href="/privacy">Read our Privacy &amp; Cookie Policy &rarr;</Link>
              <Link href="/">Back to GrindHub</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
