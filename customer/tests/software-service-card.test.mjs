import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {SERVICES} from '../domain.mjs';
import {createHelpState} from '../help-data.mjs';

test('the Services Software card starts software help rather than email', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const cards = html.match(/<div class="original-services"[^>]*>([\s\S]*?)<\/div>/u)?.[1] ?? '';
  const route = [...cards.matchAll(/<button data-service="([^"]+)"[^>]*>(?:(?!<\/button>)[\s\S])*?<span>Software<\/span><\/button>/gu)];
  assert.equal(route.length, 1);
  const software = createHelpState({category: route[0][1]});
  assert.equal(software.context.category, 'performance');
  assert.equal(software.guide.service, 'windows');
  assert.ok(software.guide.questions.includes('app'));
  const emailService = SERVICES.find(service => service.id === 'email');
  assert.ok(emailService);
  const email = createHelpState({category: emailService.id});
  assert.equal(email.context.category, 'email');
  assert.equal(email.guide.service, 'email');
});
