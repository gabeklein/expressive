import { baseConfig, registerFrameworkFlavor } from '@nativescript/vite/framework';
import { defineConfig, mergeConfig } from 'vite';

import { bundle } from './native';
import { expressive } from './vite';

registerFrameworkFlavor({ flavor: 'expressive' });

export default defineConfig(({ mode }) => mergeConfig(baseConfig({ mode, flavor: 'expressive' }), { plugins: [bundle(), expressive()] }));
