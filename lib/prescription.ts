export type PrescriptionMedicine = {
  id: string
  name: string
  quantity: string
  requiresPrescription: boolean
}

const maximumMedicineCount = 50
const maximumMedicineNameLength = 150
const maximumQuantityLength = 80

export function parsePrescriptionMedicines(value: unknown): PrescriptionMedicine[] | null {
  if (!Array.isArray(value) || value.length > maximumMedicineCount) return null

  const ids = new Set<string>()
  const medicines: PrescriptionMedicine[] = []

  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return null
    if (!('id' in item) || !('name' in item) || !('quantity' in item) || !('requiresPrescription' in item)) return null

    const { id, name, quantity, requiresPrescription } = item
    if (
      typeof id !== 'string' ||
      typeof name !== 'string' ||
      typeof quantity !== 'string' ||
      typeof requiresPrescription !== 'boolean'
    ) {
      return null
    }

    const trimmedId = id.trim()
    const trimmedName = name.trim()
    const trimmedQuantity = quantity.trim()
    if (
      !trimmedId ||
      trimmedId.length > 100 ||
      ids.has(trimmedId) ||
      !trimmedName ||
      trimmedName.length > maximumMedicineNameLength ||
      !trimmedQuantity ||
      trimmedQuantity.length > maximumQuantityLength
    ) {
      return null
    }

    ids.add(trimmedId)
    medicines.push({
      id: trimmedId,
      name: trimmedName,
      quantity: trimmedQuantity,
      requiresPrescription,
    })
  }

  return medicines
}
