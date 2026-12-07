<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Database\Connection;
use RuntimeException;

class WfhTransactionIdGenerator
{
    public function next(Connection $connection): string
    {
        // The request table has several rows per ID and no unique ID constraint.
        // Keep its existing eight-digit series while blocking concurrent inserts
        // until the surrounding request transaction commits.
        $row = $connection->selectOne("
            SELECT MAX(TRY_CONVERT(bigint, transaction_id)) AS last_id
            FROM wfh_request_list WITH (TABLOCKX, HOLDLOCK)
            WHERE LEN(transaction_id) = 8
              AND transaction_id NOT LIKE '%[^0-9]%'
        ");
        $next = (int) ($row->last_id ?? 0) + 1;
        if ($next > 99999999) {
            throw new RuntimeException('The request number series has been exhausted.');
        }

        return str_pad((string) $next, 8, '0', STR_PAD_LEFT);
    }
}
