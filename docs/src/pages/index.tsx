import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';

import styles from './index.module.css';

type FeatureItem = {
  title: string;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'Privacy First',
    description: (
      <>
        Your data stays yours. Yew Search is self-hosted, giving you complete
        control over your search index and personal information. No tracking,
        no data mining, no third parties.
      </>
    ),
  },
  {
    title: 'Full-Stack Search',
    description: (
      <>
        Built with NestJS backend and Svelte frontend, Yew Search provides a
        modern, fast search experience. Connect integrations like Gmail to
        search across all your content in one place.
      </>
    ),
  },
  {
    title: 'Self-Hosted',
    description: (
      <>
        Deploy with Docker Compose in minutes. Run Yew Search on your own
        infrastructure with full control over versioning, updates, and data
        retention. Production-ready with CalVer versioning.
      </>
    ),
  },
];

function Feature({title, description}: FeatureItem) {
  return (
    <div className={clsx('col col--4')}>
      <div className="text--center padding-horiz--md">
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
      </div>
    </div>
  );
}

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div className="container">
        <Heading as="h1" className="hero__title">
          {siteConfig.title}
        </Heading>
        <p className="hero__subtitle">{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/homelab/getting-started"
            style={{marginRight: '1rem'}}>
            Get Started
          </Link>
          <Link
            className="button button--outline button--secondary button--lg"
            to="/homelab/getting-started/server-deployment">
            Installation Guide
          </Link>
        </div>
      </div>
    </header>
  );
}

function HomepageFeatures(): ReactNode {
  return (
    <section className="padding-vert--xl">
      <div className="container">
        <div className="row">
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}

function QuickLinks(): ReactNode {
  return (
    <section className="padding-vert--lg" style={{backgroundColor: 'var(--ifm-background-surface-color)'}}>
      <div className="container">
        <div className="row">
          <div className="col col--12 text--center margin-bottom--lg">
            <Heading as="h2">Quick Links</Heading>
          </div>
        </div>
        <div className="row">
          <div className="col col--4">
            <div className="card margin-bottom--md">
              <div className="card__header">
                <Heading as="h3">📖 Documentation</Heading>
              </div>
              <div className="card__body">
                <p>Learn how to install, configure, and use Yew Search.</p>
                <Link to="/homelab/getting-started">Read the docs →</Link>
              </div>
            </div>
          </div>
          <div className="col col--4">
            <div className="card margin-bottom--md">
              <div className="card__header">
                <Heading as="h3">👤 Create Users</Heading>
              </div>
              <div className="card__body">
                <p>Set up your first user account using the CLI.</p>
                <Link to="/homelab/cli/list-of-commands">Create a user →</Link>
              </div>
            </div>
          </div>
          <div className="col col--4">
            <div className="card margin-bottom--md">
              <div className="card__header">
                <Heading as="h3">🏗️ Architecture</Heading>
              </div>
              <div className="card__body">
                <p>Understand the technical architecture and design decisions.</p>
                <Link to="/dev/getting-started/architecture">View architecture →</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout
      title="Documentation"
      description="Self-hosted, privacy-focused personal search engine. Search across Gmail and more with Yew Search.">
      <HomepageHeader />
      <main>
        <HomepageFeatures />
        <QuickLinks />
      </main>
    </Layout>
  );
}
