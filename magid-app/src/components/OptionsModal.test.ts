import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { OptionsModal } from './OptionsModal';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';
import appPackage from '../../package.json';
// not in the package's exports map: read from the workspace's node_modules
import corePackage from '../../../node_modules/@magiden/client-core/package.json';

describe('OptionsModal: versions', () => {
  let magid: ReturnType<typeof magidTestInstance>;
  let rendered: Rendered<object>;

  beforeEach(() => {
    magid = magidTestInstance();
  });

  afterEach(() => {
    rendered.fixture.destroy();
    magid.dispose();
    magid.host.root.remove();
  });

  it('shows the client’s version and the client core’s it runs on', () => {
    rendered = withMagid(magid, '<div magidOptionsModal baseUrl="http://localhost:8080"></div>', [OptionsModal]);

    expect(rendered.element.textContent).toContain(`Magid Angular client ${appPackage.version} · client core ${corePackage.version}`);
  });
});
