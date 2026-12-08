import { LegalFrame } from '../components/lp/LegalFrame'
import { privacyDoc, termsDoc } from './legalDocs'

export function Privacy() {
  return <LegalFrame {...privacyDoc} />
}

export function Terms() {
  return <LegalFrame {...termsDoc} />
}
