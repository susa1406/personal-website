import { createContext, useContext, useState } from 'react'
import { CURRENCIES, getCurrency, setStoredCurrency } from '../utils/helpers'

const CurrencyContext = createContext()

export function CurrencyProvider({ children }) {
  const [currency, setCurrencyState] = useState(getCurrency)

  function setCurrency(code) {
    if (!CURRENCIES[code]) return
    setStoredCurrency(code)
    setCurrencyState(code)
    window.dispatchEvent(new Event('jarvis-data-updated'))
  }

  const currencyInfo = CURRENCIES[currency] || CURRENCIES.INR

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, currencyInfo, currencies: CURRENCIES }}>
      {children}
    </CurrencyContext.Provider>
  )
}

export function useCurrency() {
  return useContext(CurrencyContext)
}
