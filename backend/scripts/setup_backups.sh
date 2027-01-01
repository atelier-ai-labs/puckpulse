#!/bin/bash
# One-time setup for the nightly database backup (backup_database.py). Needs the Azure CLI, logged in. Safe to run again.
#
#   scripts/setup_backups.sh
#
# 1. A storage account only for backups: private, no access keys, and deleted files can be recovered for 30 days.
# 2. Clean-up rules: nightly backups are kept 30 days, monthly ones a year.
# 3. The nightly job gets an identity that may write to that one container, and you get to read it.
# 4. BACKUP_CONTAINER_URL on the job, which turns the backups on.
# Costs about two cents a month: under 1 GB with everything that can be recovered, and the job already runs.
set -euo pipefail
RG=nhl-dashboard-rg JOB=nhl-standings-ingest ACCOUNT=puckpulsebackups CONTAINER=database LOCATION=westus2
URL="https://$ACCOUNT.blob.core.windows.net/$CONTAINER"

az storage account show -n $ACCOUNT -g $RG -o none 2>/dev/null ||
    az storage account create -n $ACCOUNT -g $RG -l $LOCATION --sku Standard_LRS --kind StorageV2 \
        --allow-blob-public-access false --allow-shared-key-access false --min-tls-version TLS1_2 --https-only true -o none
az storage account blob-service-properties update -n $ACCOUNT -g $RG \
    --enable-delete-retention true --delete-retention-days 30 \
    --enable-container-delete-retention true --container-delete-retention-days 30 -o none
az storage container-rm create --storage-account $ACCOUNT -g $RG -n $CONTAINER --public-access off -o none

rule() { echo "{\"enabled\":true,\"name\":\"$1\",\"type\":\"Lifecycle\",\"definition\":{\"filters\":{\"blobTypes\":[\"blockBlob\"],\"prefixMatch\":[\"$CONTAINER/$1/\"]},\"actions\":{\"baseBlob\":{\"delete\":{\"daysAfterModificationGreaterThan\":$2}}}}}"; }
az storage account management-policy create --account-name $ACCOUNT -g $RG -o none \
    --policy "{\"rules\":[$(rule daily 30),$(rule monthly 365)]}"

scope="$(az storage account show -n $ACCOUNT -g $RG --query id -o tsv)/blobServices/default/containers/$CONTAINER"
az containerapp job identity assign -n $JOB -g $RG --system-assigned -o none
job=$(az containerapp job show -n $JOB -g $RG --query identity.principalId -o tsv)
me=$(az ad signed-in-user show --query id -o tsv)
az role assignment create --assignee-object-id "$job" --assignee-principal-type ServicePrincipal --role "Storage Blob Data Contributor" --scope "$scope" -o none
az role assignment create --assignee-object-id "$me" --assignee-principal-type User --role "Storage Blob Data Reader" --scope "$scope" -o none

az containerapp job update -n $JOB -g $RG --set-env-vars "BACKUP_CONTAINER_URL=$URL" -o none
echo "Done. The next nightly run backs up to $URL"
