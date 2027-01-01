import { expect, it, vi } from 'vitest'
import { closeView } from '../src/reader/foliate'

// foliate's paginator throws when the book is left before its first page is there; in React's cleanup
// that error would unmount the whole app
it('takes the book view out of the page even if foliate fails while closing it', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const view = {
    close: vi.fn(() => {
      throw new TypeError("Cannot read properties of undefined (reading 'destroy')")
    }),
    remove: vi.fn(),
  }
  expect(() => closeView(view)).not.toThrow()
  expect(view.remove).toHaveBeenCalledOnce()
  expect(warn).toHaveBeenCalledOnce()
  warn.mockRestore()
})
