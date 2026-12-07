<?php

declare(strict_types=1);

use App\Services\WfhTransactionIdGenerator;
use Illuminate\Database\Connection;

it('continues the existing zero-padded request series', function (): void {
    $connection = Mockery::mock(Connection::class);
    $connection->shouldReceive('selectOne')->once()->andReturn((object) ['last_id' => 741]);

    expect((new WfhTransactionIdGenerator)->next($connection))->toBe('00000742');
});

it('starts at one when there are no request IDs yet', function (): void {
    $connection = Mockery::mock(Connection::class);
    $connection->shouldReceive('selectOne')->once()->andReturn((object) ['last_id' => null]);

    expect((new WfhTransactionIdGenerator)->next($connection))->toBe('00000001');
});

it('rejects an exhausted eight-digit series', function (): void {
    $connection = Mockery::mock(Connection::class);
    $connection->shouldReceive('selectOne')->once()->andReturn((object) ['last_id' => 99999999]);

    expect(fn () => (new WfhTransactionIdGenerator)->next($connection))
        ->toThrow(RuntimeException::class);
});
