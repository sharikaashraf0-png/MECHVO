import { normalizeCategory } from '../../api/equipmentCatalog.js'

export function getLinkablePhysicalUnits(listing, units, listings) {
  const linkedIds = new Set(
    listings.flatMap((row) => (row.physical_units || []).map((unit) => String(unit.id))),
  )

  return units.filter((unit) =>
    String(unit.name || '').trim().toLocaleLowerCase() === String(listing.name || '').trim().toLocaleLowerCase()
    && normalizeCategory(unit.category) === normalizeCategory(listing.category)
    && unit.equipment_size === listing.equipment_size
    && !linkedIds.has(String(unit.id)),
  )
}

export function getPhysicalUnitLinkGuidance(listing, linkableUnits) {
  if (listing.physical_stock > 0) return ''
  if (linkableUnits.length > 0) {
    return 'Matching physical units are ready to link. Select a unit below.'
  }
  return `No eligible physical units found. Add genuine ${listing.name} units in Admin Equipment with a matching category and size, then refresh. Units linked to another rental type cannot be reused.`
}
