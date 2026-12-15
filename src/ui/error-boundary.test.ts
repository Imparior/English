import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CrashScreen, ErrorBoundary } from './ErrorBoundary';

describe('app-root error boundary (M1)', () => {
  it('turns a render error into state, not a white page', () => {
    expect(ErrorBoundary.getDerivedStateFromError(new Error('boom')).error?.message).toBe('boom');
    expect(ErrorBoundary.getDerivedStateFromError('plain string').error?.message).toBe('plain string');
  });

  it('the crash screen explains in Russian and offers "export backup" and reload', () => {
    const html = renderToStaticMarkup(createElement(CrashScreen, { message: 'Cannot read properties of undefined' }));
    expect(html).toContain('Что-то пошло не так');
    expect(html).toContain('Скачать резервную копию');
    expect(html).toContain('Перезагрузить');
    expect(html).toContain('Cannot read properties of undefined');
    expect(html).toContain('role="alert"');
  });

  it('children render normally when nothing failed', () => {
    const html = renderToStaticMarkup(createElement(ErrorBoundary, null, createElement('p', null, 'fine')));
    expect(html).toBe('<p>fine</p>');
  });
});
