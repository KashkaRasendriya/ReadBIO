import type { PortfolioBundle } from './types.js';

export const DEFAULT_AVATAR_PATH = '/default-avatar.svg';

/**
 * Clean-state / fresh boilerplate portfolio bundle.
 * Contains zero dummy entries, zero personal data, and zero personal assets.
 */
export function createBlankPortfolioBundle(): PortfolioBundle {
  return {
    revision: 1,
    site: {
      author: {
        name: 'Your Name',
        headline: 'Your Role or Headline',
        location: '',
        pronouns: '',
        avatar: DEFAULT_AVATAR_PATH,
      },
      seo: {
        title: 'Portfolio',
        description: 'Personal portfolio and online resume.',
        type: 'website',
        twitterCreator: '',
        robots: 'index, follow',
      },
    },
    categories: {
      sections: [
        { id: 'about', label: 'About', kind: 'builtin', visible: true },
        {
          id: 'projects',
          label: 'Projects',
          kind: 'custom',
          visible: true,
          layout: 'project',
        },
        {
          id: 'side-projects',
          label: 'Side Projects',
          kind: 'custom',
          visible: true,
          layout: 'project',
        },
        {
          id: 'skills',
          label: 'Skills',
          kind: 'custom',
          visible: true,
          layout: 'skill',
        },
        {
          id: 'certifications',
          label: 'Certifications & Courses',
          kind: 'custom',
          visible: true,
          layout: 'certification',
        },
        { id: 'awards', label: 'Awards', kind: 'builtin', visible: true },
        { id: 'edu', label: 'Education', kind: 'builtin', visible: true },
        {
          id: 'organizations',
          label: 'Organizations & Leadership',
          kind: 'custom',
          visible: true,
          layout: 'timeline',
        },
        { id: 'jobs', label: 'Volunteering', kind: 'builtin', visible: true },
        { id: 'links', label: 'Contact', kind: 'builtin', visible: true },
        { id: 'talks', label: 'Speaking', kind: 'builtin', visible: false },
        {
          id: 'experience',
          label: 'Experience',
          kind: 'custom',
          visible: false,
          layout: 'timeline',
        },
        {
          id: 'publications',
          label: 'Publications & Research',
          kind: 'custom',
          visible: false,
          layout: 'timeline',
        },
        {
          id: 'languages',
          label: 'Languages',
          kind: 'custom',
          visible: false,
          layout: 'skill',
        },
      ],
      itemOrders: {},
    },
    about: {
      frontmatter: {},
      body: '',
    },
    items: {
      links: [],
      talks: [],
      awards: [],
      jobs: [],
      edu: [],
      posts: [],
      custom: [],
    },
  };
}
