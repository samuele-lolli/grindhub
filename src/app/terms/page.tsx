'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Globe } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useSettingsStore } from '@/stores/settings-store';
import styles from '../legal.module.css';

/**
 * TermsOfServicePage — Terms of Service covering non-gambling & no-tax-advice
 * disclaimers, 18+ age requirement, UGC license & EU DSA notice-and-takedown,
 * IP/anti-abuse, modifications, Italian Civil Code Art. 1229 / EU Dir. 93/13
 * liability savings clause, and governing law (Italy / Rome I).
 */
export default function TermsOfServicePage() {
  const { locale, setLocale } = useI18n();
  const setLocalSettingsOnly = useSettingsStore((s) => s.setLocalSettingsOnly);
  const isIt = locale === 'it';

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

      <h1 className={styles.title}>{isIt ? 'Termini di Servizio' : 'Terms of Service'}</h1>
      <span className={styles.lastUpdated}>
        {isIt ? 'Ultimo aggiornamento: Novembre 2026' : 'Last updated: November 2026'}
      </span>

      <div className={styles.content}>
        {isIt ? (
          <>
            <p>
              Ti invitiamo a leggere attentamente i presenti Termini di Servizio (&quot;Termini&quot;) prima di accedere o utilizzare la piattaforma <strong>GrindHub</strong>. Creando un account o utilizzando il servizio, accetti integralmente i presenti Termini.
            </p>

            <h2>1. Natura del Servizio, Esclusione Gioco d&apos;Azzardo e Nessuna Consulenza Fiscale/Finanziaria</h2>
            <p>
              GrindHub è esclusivamente un software di contabilità personale, tracciamento statistico, gestione bankroll multi-conto e community per giocatori di poker sportivo (MTT). GrindHub <strong>NON è un operatore di gioco d&apos;azzardo</strong>, non offre giochi a soldi veri, non accetta scommesse, non funge da intermediario finanziario o di staking e non detiene né trasferisce fondi reali degli utenti.
            </p>
            <p>
              <strong>Nessuna Consulenza Fiscale, Contabile, Legale o Finanziaria:</strong> i report, i grafici, i calcoli di profitto/ROI e le esportazioni CSV/JSON di GrindHub hanno scopo puramente informativo e personale e <strong>non costituiscono contabilità fiscale ufficiale, consulenza tributaria, legale o finanziaria</strong>. Resti l&apos;unico responsabile delle tue dichiarazioni fiscali e del rispetto delle normative locali sul poker e sulla tassazione applicabili nella tua giurisdizione.
            </p>

            <h2>2. Requisito di Età (18+) e Sicurezza dell&apos;Account</h2>
            <p>
              L&apos;utilizzo di GrindHub è riservato esclusivamente a persone fisiche di età pari o superiore a <strong>18 anni</strong> (o alla maggiore età legale prevista nella propria giurisdizione). Accedendo alla piattaforma dichiari e garantisci di soddisfare tale requisito. L&apos;accesso avviene tramite Google OAuth 2.0; sei l&apos;unico responsabile della sicurezza del tuo account Google e di ogni attività svolta tramite la tua sessione autenticata.
            </p>

            <h2>3. Accuratezza dei Dati Inseriti e Modalità Demo</h2>
            <p>
              Tutte le metriche statistiche (ROI %, ITM %, ABI, rendimento orario, curve di profitto e saldo giocabile) dipendono esclusivamente dalle sessioni, dai depositi, prelievi, trasferimenti e rettifiche inseriti direttamente da te. GrindHub mette a disposizione una Modalità Demo con dati sintetici puramente dimostrativi (isolati dalla community pubblica) che puoi azzerare permanentemente in qualsiasi momento con un click.
            </p>

            <h2>4. Contenuti degli Utenti (UGC), Licenza e Segnalazione Abusi (DSA Art. 16)</h2>
            <p>
              Le sezioni Social Feed, Leaderboard e Profili Pubblici consentono la condivisione volontaria dei risultati secondo le tue impostazioni di privacy (le metriche monetarie sono nascoste per impostazione predefinita). È severamente vietato pubblicare contenuti illegali, diffamatori, offensivi, molesti, spam, violazioni di diritti di terzi o dichiarazioni fraudolente. Resti l&apos;unico responsabile dei contenuti che pubblichi.
            </p>
            <p>
              Pubblicando contenuti pubblici su GrindHub, concedi al gestore della piattaforma una licenza limitata, non esclusiva, gratuita e revocabile per ospitare, elaborare e mostrare tali contenuti esclusivamente ai fini del funzionamento della piattaforma; tale licenza cessa automaticamente con l&apos;eliminazione del contenuto o dell&apos;account. Ai sensi dell&apos;Art. 16 del Regolamento (UE) 2022/2065 (<strong>Digital Services Act</strong>), puoi segnalare contenuti illeciti o abusi scrivendo a <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a> con i dettagli del contenuto da esaminare.
            </p>

            <h2>5. Proprietà Intellettuale e Divieto di Abusi Tecnici</h2>
            <p>
              Il marchio GrindHub, il codice sorgente, il design dell&apos;interfaccia, le visualizzazioni telemetriche e tutti i relativi diritti di proprietà intellettuale restano di esclusiva titolarità del gestore della piattaforma. È vietato effettuare scraping automatizzato di profili o dati altrui, tentare di aggirare le policy di sicurezza/RLS, svolgere reverse engineering non autorizzato, impersonare altri utenti o generare traffico abusivo verso le API del servizio.
            </p>

            <h2>6. Proprietà dei Dati, Modifiche del Servizio e Sospensione/Chiusura Account</h2>
            <p>
              Mantieni il 100% della proprietà dei dati che registri su GrindHub. Puoi esportare in ogni momento il registro completo (inclusi dati social) in CSV o JSON da <strong>Impostazioni &gt; Generali &amp; Dati</strong> ed eliminare in modo irreversibile il tuo account da <strong>Impostazioni &gt; Privacy &gt; Zona Pericolosa</strong> digitando <code>ELIMINA</code>.
            </p>
            <p>
              GrindHub si riserva il diritto di aggiornare, modificare o interrompere funzionalità del servizio, aggiornare i presenti Termini (pubblicando la nuova data di aggiornamento) e rimuovere contenuti non conformi o sospendere/terminare gli account responsabili di violazioni dei Termini o abusi tecnici.
            </p>

            <h2>7. Esclusione di Garanzie e Limitazione di Responsabilità</h2>
            <p>
              GrindHub è fornito &quot;così com&apos;è&quot; (&quot;as-is&quot;) e secondo disponibilità (&quot;as-available&quot;), senza garanzie esplicite o implicite di risultato economico o continuità ininterrotta. Nei limiti massimi consentiti dalla legge applicabile, GrindHub non è responsabile per perdite ai tavoli da poker, varianza, decisioni di bankroll management, errori nei dati inseriti dall&apos;utente o interruzioni di servizi esterni di terze parti.
            </p>
            <p>
              Nulla nei presenti Termini esclude o limita la responsabilità del gestore per <strong>dolo o colpa grave</strong> (Art. 1229 del Codice Civile italiano) né alcun altro diritto inderogabile riconosciuto ai consumatori ai sensi della Direttiva 93/13/CEE e della normativa europea applicabile.
            </p>

            <h2>8. Legge Applicabile, Foro Competente, Salvaguardia e Contatti</h2>
            <p>
              I presenti Termini sono regolati dalla <strong>legge italiana</strong>, fatti salvi in ogni caso i diritti inderogabili di protezione del consumatore previsti dalla legge del Paese di residenza abituale dell&apos;utente nell&apos;Unione Europea (Regolamento (CE) n. 593/2008 &quot;Roma I&quot;). Qualora una disposizione dei presenti Termini fosse ritenuta invalida o inapplicabile, le restanti disposizioni rimarranno pienamente valide ed efficaci. Per comunicazioni legali o segnalazioni, scrivi a <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a>.
            </p>

            <div className={styles.footerLinks}>
              <Link href="/privacy">Consulta l&apos;Informativa sulla Privacy &amp; Cookie &rarr;</Link>
              <Link href="/">Torna a GrindHub</Link>
            </div>
          </>
        ) : (
          <>
            <p>
              Please read these Terms of Service (&quot;Terms&quot;) carefully before accessing or using the <strong>GrindHub</strong> platform. By creating an account or using the service, you agree to be bound by these Terms.
            </p>

            <h2>1. Nature of the Service, Non-Gambling &amp; No Tax/Financial Advice Disclaimer</h2>
            <p>
              GrindHub is strictly a personal accounting, statistical telemetry, multi-account bankroll ledger, and community software tool for tournament poker players (MTT). GrindHub <strong>is NOT a gambling operator</strong>, does not offer real-money games, does not accept wagers, does not provide financial or staking brokerage services, and never holds or transfers user funds.
            </p>
            <p>
              <strong>No Tax, Accounting, Legal, or Financial Advice:</strong> All charts, profit/ROI calculations, bankroll summaries, and CSV/JSON exports are provided solely for personal tracking and informational purposes and <strong>do not constitute official tax accounting, tax advice, legal advice, or financial advice</strong>. You remain solely responsible for your own tax filings and compliance with local gambling and tax laws in your jurisdiction.
            </p>

            <h2>2. Age Requirement (18+) &amp; Account Security</h2>
            <p>
              GrindHub is intended strictly for individuals who are at least <strong>18 years of age</strong> (or the legal age of majority in their jurisdiction). By signing in, you represent and warrant that you meet this requirement. Authentication is performed via Google OAuth 2.0, and you are solely responsible for safeguarding your Google credentials and any actions taken through your signed-in session.
            </p>

            <h2>3. Accuracy of User-Entered Data &amp; Demo Mode</h2>
            <p>
              All telemetry metrics (ROI %, ITM %, ABI, hourly rate, equity curves, and playable bankroll balances) depend strictly on the sessions, deposits, withdrawals, transfers, and adjustments you record. Upon onboarding, Demo Mode may populate synthetic sample data (isolated from the public community) for demonstration purposes, which you can permanently wipe with a single click.
            </p>

            <h2>4. User-Generated Content (UGC), License &amp; Abuse Reporting (EU DSA Art. 16)</h2>
            <p>
              Social Feed posts, comments, leaderboards, and public player cards are subject to your privacy settings (monetary metrics default to private). You agree not to post unlawful, abusive, harassing, defamatory, infringing, spam, or knowingly fabricated content, and you remain solely responsible for all content you publish.
            </p>
            <p>
              By publishing public content on GrindHub, you grant the platform operator a limited, non-exclusive, royalty-free, revocable license to host, process, and display that content solely to operate the service; this license terminates automatically when you delete the content or your account. In accordance with Article 16 of Regulation (EU) 2022/2065 (<strong>EU Digital Services Act</strong>), you may report unlawful or abusive content by emailing <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a> with details of the item to review.
            </p>

            <h2>5. Intellectual Property &amp; Prohibited Technical Abuse</h2>
            <p>
              The GrindHub name, source code, interface design, telemetry visualizations, and all associated intellectual property remain the exclusive property of the platform operator. You agree not to scrape user profiles or community data, attempt to bypass database security/RLS policies, reverse-engineer unauthorized parts of the platform, impersonate other players, or subject the service APIs to automated abuse.
            </p>

            <h2>6. Data Ownership, Service Changes &amp; Account Suspension/Termination</h2>
            <p>
              You retain full ownership of all data you record on GrindHub. You may export your complete session log, bankroll ledger, goals, and social data in CSV or JSON format at any time via <strong>Settings &gt; General &amp; Data</strong>, and permanently erase your account via <strong>Settings &gt; Privacy &gt; Danger Zone</strong> by typing <code>DELETE</code>.
            </p>
            <p>
              We reserve the right to update, modify, or discontinue features, revise these Terms (updating the effective date above), and remove violating content or suspend/terminate accounts engaging in abuse or breaching these Terms.
            </p>

            <h2>7. Disclaimer of Warranties &amp; Limitation of Liability</h2>
            <p>
              GrindHub is provided on an &quot;as-is&quot; and &quot;as-available&quot; basis without express or implied warranties of economic results or uninterrupted uptime. To the fullest extent permitted by applicable law, GrindHub disclaims liability for poker table losses, variance, bankroll decisions, inaccuracies in user-entered records, or outages of third-party poker platforms or infrastructure providers.
            </p>
            <p>
              Nothing in these Terms excludes or limits liability for <strong>willful misconduct (<em>dolo</em>) or gross negligence (<em>colpa grave</em>)</strong> under Article 1229 of the Italian Civil Code, nor any non-excludable statutory consumer rights under EU Directive 93/13/EEC and applicable European Union law.
            </p>

            <h2>8. Governing Law, Jurisdiction, Severability &amp; Contact</h2>
            <p>
              These Terms are governed by the <strong>laws of Italy</strong>, without prejudice to mandatory consumer protection provisions of your country of habitual residence within the European Union (Regulation (EC) No 593/2008 &quot;Rome I&quot;). If any provision of these Terms is held invalid or unenforceable, the remaining provisions shall remain in full force and effect. For legal notices or abuse reports, contact <a href="mailto:privacy@grindhub.app">privacy@grindhub.app</a>.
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
