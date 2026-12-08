import { describe, expect, it } from 'vitest'
import { collectLicenses, packageDirOf, readPackageLicense, thirdPartyText, webUrl } from '../server/licenses'

describe('third-party licenses', () => {
  it('finds the package of a module id', () => {
    expect(packageDirOf('/p/node_modules/react/index.js')).toBe('/p/node_modules/react')
    expect(packageDirOf('/p/node_modules/@scope/pkg/dist/a.js?commonjs-es-import')).toBe('/p/node_modules/@scope/pkg')
    // nested: the innermost package
    expect(packageDirOf('/p/node_modules/a/node_modules/b/lib/x.js')).toBe('/p/node_modules/a/node_modules/b')
    expect(packageDirOf('\0/p/node_modules/dexie/dist/dexie.mjs')).toBe('/p/node_modules/dexie')
    expect(packageDirOf('C:\\p\\node_modules\\react\\index.js')).toBe('C:/p/node_modules/react')
    expect(packageDirOf('/p/src/App.tsx')).toBeNull()
    expect(packageDirOf('\0vite/preload-helper.js')).toBeNull()
  })

  it('turns package.json links into web links', () => {
    expect(webUrl('github:spencermountain/efrt')).toBe('https://github.com/spencermountain/efrt')
    expect(webUrl('spencermountain/efrt')).toBe('https://github.com/spencermountain/efrt')
    expect(webUrl('git+https://github.com/facebook/react.git')).toBe('https://github.com/facebook/react')
    expect(webUrl('git://github.com/a/b.git')).toBe('https://github.com/a/b')
    expect(webUrl('git+ssh://git@github.com/a/b.git')).toBe('https://github.com/a/b')
    expect(webUrl('https://react.dev/')).toBe('https://react.dev/')
    expect(webUrl('file:../x')).toBeUndefined()
    expect(webUrl(undefined)).toBeUndefined()
  })

  it('reads name, version, license and the full text of a real package', () => {
    const react = readPackageLicense('node_modules/react')
    expect(react).toMatchObject({ name: 'react', license: 'MIT' })
    expect(react.text).toContain('Permission is hereby granted')
    expect(react.homepage).toMatch(/^https:\/\//)
  })

  it('lists each package once and puts every notice into the text file', () => {
    const list = collectLicenses(['node_modules/react', 'node_modules/dexie', 'node_modules/react', 'node_modules/missing-package'])
    expect(list.map(p => p.name)).toEqual(['dexie', 'react'])
    const text = thirdPartyText(list)
    expect(text).toContain(`react ${list[1].version} (MIT)`)
    expect(text).toContain('Apache License')
  })
})
