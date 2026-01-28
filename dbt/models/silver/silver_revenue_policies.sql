{{
  config(
    materialized='table',
    tags=['silver', 'policy', 'revenue_governance']
  )
}}

{#
  Silver Reference Table: Revenue Policies

  Purpose: Policy definitions for revenue calculation governance
  Grain: One row per policy

  Policy Types:
  - official: 公式売上（評価・経営報告用、期中変更禁止）
  - ops: 施策売上（施策効果判定用、複数定義可）

  Policy Elements:
  - cancel_handling: exclude/include
  - tax_handling: include/exclude
  - shipping_handling: include/exclude
  - discount_handling: deduct/separate
  - date_basis: order_date/ship_date
  - refund_handling: exclude/include
#}

WITH policy_seed AS (
    SELECT * FROM {{ ref('revenue_policy_registry') }}
),

final AS (
    SELECT
        policy_id,
        policy_name,
        policy_type,
        version,
        CONCAT(policy_name, '@v', version) AS policy_version_label,

        -- Effective period
        effective_from::DATE AS effective_from,
        CASE
            WHEN effective_to IS NULL OR effective_to = '' THEN NULL
            ELSE effective_to::DATE
        END AS effective_to,

        -- Policy elements
        cancel_handling,
        tax_handling,
        shipping_handling,
        discount_handling,
        date_basis,
        refund_handling,

        -- Status
        CASE WHEN is_active = 'true' THEN TRUE ELSE FALSE END AS is_active,

        -- Metadata
        CURRENT_TIMESTAMP() AS dw_updated_at

    FROM policy_seed
)

SELECT * FROM final
